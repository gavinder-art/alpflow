import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  RotateCcw,
  Send,
  Database,
  CheckCircle2,
  AlertTriangle,
  PlusCircle,
  PhoneCall,
  Sparkles,
  ChevronDown,
  ChevronUp,
  BookOpen
} from 'lucide-react';
import { aiRequest, trainAgentTurnApi } from './agent-ai/api';
import { AUTOMOTIVE_VARIABLE_LIBRARY, normalizeVariableKey } from '../config/useCaseBlueprints';

const SAMPLE_BY_KEY = new Map(AUTOMOTIVE_VARIABLE_LIBRARY.map(v => [v.key, v.sampleValue]));

function buildDefaultSampleContext(agentForm = {}) {
  const params = Array.isArray(agentForm.parameters) ? agentForm.parameters : [];
  const ctx = {};
  if (params.length > 0) {
    params.forEach((p) => {
      const key = String(p?.key || '').trim();
      if (!key) return;
      const lower = normalizeVariableKey(key);
      const dbField = String(p?.db_field || '').toLowerCase();
      if (dbField === 'name' || lower.includes('customer_name') || lower === 'name') ctx[key] = 'Rajesh Sharma';
      else if (dbField === 'number' || lower.includes('mobile') || lower.includes('phone')) ctx[key] = '+919876543210';
      else if (lower.includes('dealer')) ctx[key] = agentForm.dealer_name || agentForm.agent_name || 'Kadam Motors';
      else if (SAMPLE_BY_KEY.has(lower)) ctx[key] = SAMPLE_BY_KEY.get(lower);
      else if (lower.includes('city')) ctx[key] = 'Pune';
      else if (lower.includes('model')) ctx[key] = agentForm.oem ? `${agentForm.oem} Top Model` : 'Sedan Model';
      else if (lower.includes('reg') || lower.includes('vehicle_number')) ctx[key] = 'MH12AB1234';
      else if (lower.includes('date')) ctx[key] = 'Saturday, 25th';
      else if (lower.includes('service_type')) ctx[key] = '1st Free Service';
      else ctx[key] = 'Sample Value';
    });
  } else {
    ctx.customer_name = 'Rajesh Sharma';
    if (agentForm.dealer_name) ctx.dealership_name = agentForm.dealer_name;
    if (agentForm.oem) ctx.vehicle_model = `${agentForm.oem} Top Model`;
  }
  return ctx;
}

function renderGreeting(firstMessage, ctx = {}) {
  let out = String(firstMessage || '').trim();
  Object.entries(ctx).forEach(([k, v]) => {
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\{\\{\\s*${escaped}\\s*\\}\\}`, 'gi'), String(v || ''));
  });
  return out.replace(/\{\{\s*[^{}]+\s*\}\}/g, '').replace(/\s{2,}/g, ' ').trim();
}

function getQuickPrompts(useCase = '') {
  const uc = String(useCase || '').toLowerCase();
  const base = [
    'Showroom Sunday ko khula rehta hai kya?',
    'Main aath December ko aaunga.',
    'Ruko ek minute, main bahar aa raha hoon.',
    'Abhi kya offers ya discount chal rahe hain?',
    'Abhi main drive kar raha hoon, shaam ko call karna.'
  ];
  if (uc.includes('service-offer')) {
    return [
      'Service carnival offer mein kya discount hai aur kab tak valid hai?',
      'Ruko ek minute, main bahar aa raha hoon.',
      'Workshop Sunday ko khula rehta hai kya?',
      'Pickup drop milta hai kya?'
    ];
  }
  if (uc.includes('annual')) {
    return [
      'AMC Joyride package mein kya benefits aur savings milti hai?',
      'Mere paas pehle se Joyride card hai.',
      'Ruko ek minute, main bahar aa raha hoon.',
      'Workshop Sunday ko khula rehta hai kya?'
    ];
  }
  if (uc.includes('inbound')) {
    return [
      'Gaadi ke brake fail ho rahe hain aur engine se smoke aa raha hai.',
      'Showroom address aur spare parts timings kya hain?',
      'Pichli baar service bill galat bana tha, mujhe complain karni hai.',
      'Ok yes, bataiye aage.'
    ];
  }
  if (uc.includes('service')) {
    return [
      'Service ka kitna kharcha aayega aur pick-up milega kya?',
      'Main aath December ko aaunga.',
      'Ruko ek minute, main bahar aa raha hoon.',
      'Workshop Sunday ko khula rehta hai kya?'
    ];
  }
  if (uc.includes('insurance')) {
    return [
      'Isme zero dep, documents aur cashless claim kaise milta hai?',
      'Total kitna premium aayega?',
      'Mera insurance already ho gaya hai.',
      'Abhi busy hoon, kal call karna.'
    ];
  }
  if (uc.includes('feedback') || uc.includes('psf')) {
    return [
      'Gaadi ke brake fail ho rahe hain, emergency check chahiye.',
      'Mainne service nahi karwayi, mera driver gaya tha.',
      'Haan service theek thi, bas rating deni hai.',
      'Abhi busy hoon, baad mein baat karte hain.'
    ];
  }
  return base;
}

export default function AgentSimulatorTab({
  agentId,
  agentForm,
  onKbUpdated,
  onOpenRealTestCall,
  showToast
}) {
  const initialCtx = useMemo(() => buildDefaultSampleContext(agentForm), [agentForm]);
  const [sampleContext, setSampleContext] = useState(initialCtx);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [expandedRag, setExpandedRag] = useState({});
  const [faqEditorIdx, setFaqEditorIdx] = useState(null);
  const [faqDraft, setFaqDraft] = useState({ question: '', answer: '' });
  const [savingFaq, setSavingFaq] = useState(false);

  const [suiteLoading, setSuiteLoading] = useState(false);
  const [suiteResult, setSuiteResult] = useState(null);
  const [expandedScenario, setExpandedScenario] = useState(null);

  const renderedFirstMessage = useMemo(
    () => renderGreeting(agentForm?.first_message, sampleContext),
    [agentForm?.first_message, sampleContext]
  );

  useEffect(() => {
    setSampleContext(initialCtx);
  }, [initialCtx]);

  useEffect(() => {
    setMessages(
      renderedFirstMessage
        ? [{ role: 'agent', text: renderedFirstMessage, isGreeting: true }]
        : []
    );
  }, [agentId, renderedFirstMessage]);

  const quickPrompts = useMemo(() => getQuickPrompts(agentForm?.use_case), [agentForm?.use_case]);

  const resetCall = () => {
    setMessages(renderedFirstMessage ? [{ role: 'agent', text: renderedFirstMessage, isGreeting: true }] : []);
    setExpandedRag({});
    setFaqEditorIdx(null);
  };

  const sendTurn = async (textToSend) => {
    const clean = String(textToSend ?? input).trim();
    if (!clean || sending || !agentId) return;

    const historyForApi = messages.map(m => ({ role: m.role, text: m.text }));
    const nextCustomer = { role: 'customer', text: clean };
    setMessages(prev => [...prev, nextCustomer]);
    if (textToSend === undefined) setInput('');
    setSending(true);

    try {
      const res = await aiRequest(`/api/agent/${agentId}/simulate-turn`, {
        method: 'POST',
        body: {
          customerMessage: clean,
          history: historyForApi,
          sampleContext,
          draft: {
            system_instruction: agentForm?.system_instruction,
            first_message: agentForm?.first_message,
            language: agentForm?.language
          }
        }
      });

      setMessages(prev => [
        ...prev,
        {
          role: 'agent',
          text: res.spokenReply,
          action: res.action,
          endReason: res.endReason,
          ragUsed: res.ragUsed,
          ragQuery: res.ragQuery,
          ragSource: res.ragSource,
          ragHits: res.ragHits || [],
          checks: res.checks,
          customerQuestion: clean
        }
      ]);
    } catch (err) {
      showToast?.(err.message || 'Simulation turn failed.', 'danger');
    } finally {
      setSending(false);
    }
  };

  const openFaqSaver = (idx, msg) => {
    setFaqEditorIdx(idx);
    setFaqDraft({
      question: msg.customerQuestion || '',
      answer: ''
    });
  };

  const saveMissingFaq = async (idx, msg, { alsoTrainPrompt = false } = {}) => {
    if (!faqDraft.question.trim() || !faqDraft.answer.trim()) {
      showToast?.('Enter both the customer question and exact answer.', 'warning');
      return;
    }
    setSavingFaq(true);
    try {
      if (alsoTrainPrompt) {
        const res = await trainAgentTurnApi(agentId, {
          customerUtterance: faqDraft.question.trim(),
          badReply: msg?.text || '',
          idealReply: faqDraft.answer.trim(),
          saveAs: 'both'
        });
        if (res.agent) onKbUpdated?.(res.agent);
        setMessages(prev => prev.map((m, i) => (
          i === idx ? { ...m, savedToKb: `${res.kbSummary?.name || 'FAQ KB'} + Prompt` } : m
        )));
        setFaqEditorIdx(null);
        showToast?.('Trained BOTH Knowledge Base & Golden Prompt Reply! Re-test to confirm.', 'success');
      } else {
        const res = await aiRequest(`/api/agent/${agentId}/simulate-faq`, {
          method: 'POST',
          body: {
            question: faqDraft.question.trim(),
            answer: faqDraft.answer.trim()
          }
        });
        if (res.agent) onKbUpdated?.(res.agent);
        setMessages(prev => prev.map((m, i) => (i === idx ? { ...m, savedToKb: res.knowledgeBase?.name || 'FAQ KB' } : m)));
        setFaqEditorIdx(null);
        showToast?.(`Saved FAQ to "${res.knowledgeBase?.name || 'Knowledge Base'}". Re-test the question to verify!`, 'success');
      }
    } catch (err) {
      showToast?.(err.message || 'Could not save training.', 'danger');
    } finally {
      setSavingFaq(false);
    }
  };

  const runPreFlightSuite = async () => {
    if (!agentId || suiteLoading) return;
    setSuiteLoading(true);
    try {
      const res = await aiRequest(`/api/agent/${agentId}/simulate-suite`, {
        method: 'POST',
        body: {
          sampleContext,
          draft: {
            system_instruction: agentForm?.system_instruction,
            first_message: agentForm?.first_message,
            language: agentForm?.language
          }
        }
      });
      setSuiteResult(res);
      setExpandedScenario(res.scenarios?.find(s => s.status !== 'pass')?.id || res.scenarios?.[0]?.id || null);
    } catch (err) {
      showToast?.(err.message || 'Failed to run pre-flight test scenarios.', 'danger');
    } finally {
      setSuiteLoading(false);
    }
  };

  if (!agentId) {
    return (
      <div className="p-4 text-center text-muted">
        Save the agent first to enable interactive call simulation and RAG testing.
      </div>
    );
  }

  return (
    <div className="p-4">
      {/* Top Info + Sample [ACTIVE CALL CONTEXT] */}
      <div className="p-3 mb-4 border rounded-4 bg-light">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <div>
            <div className="fw-bold text-dark d-flex align-items-center gap-2" style={{ fontSize: '0.95rem' }}>
              <Sparkles size={16} color="#EE5C06" />
              Pre-Flight Call Simulator & Live RAG Grounding
            </div>
            <div className="text-secondary small" style={{ fontSize: '0.78rem' }}>
              Test multi-turn voice conversations, inspect Knowledge Base retrieval, and fix missed questions before dialing live leads.
            </div>
          </div>
          {onOpenRealTestCall && (
            <button
              type="button"
              className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1.5"
              style={{ borderRadius: '9px', fontWeight: 700 }}
              onClick={onOpenRealTestCall}
            >
              <PhoneCall size={14} /> Place Real Phone Call
            </button>
          )}
        </div>

        <div className="d-flex flex-wrap gap-2 mt-2 pt-2 border-top">
          <span className="text-muted small fw-semibold align-self-center me-1" style={{ fontSize: '0.75rem' }}>
            Sample Lead Row:
          </span>
          {Object.entries(sampleContext).map(([k, v]) => (
            <div
              key={k}
              className="d-inline-flex align-items-center bg-white border rounded-3 px-2 py-1 gap-1"
              style={{ fontSize: '0.75rem' }}
            >
              <span className="text-muted fw-semibold">{k}:</span>
              <input
                type="text"
                value={v}
                onChange={(e) => setSampleContext(prev => ({ ...prev, [k]: e.target.value }))}
                className="border-0 p-0 bg-transparent text-dark fw-medium"
                style={{ width: Math.max(85, Math.min(180, (String(v).length + 2) * 7.5)), outline: 'none', fontSize: '0.75rem' }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* 2-Column Simulator Workspace */}
      <div className="row g-4">
        {/* Left: Interactive Multi-Turn Simulator */}
        <div className="col-lg-7">
          <div className="border rounded-4 bg-white d-flex flex-column" style={{ height: '560px' }}>
            <div className="px-3 py-2.5 border-bottom d-flex justify-content-between align-items-center">
              <div className="fw-bold text-dark small d-flex align-items-center gap-2">
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#16a34a', display: 'inline-block' }} />
                Interactive Voice Call Dry-Run
              </div>
              <button
                type="button"
                className="btn btn-sm btn-light d-inline-flex align-items-center gap-1"
                style={{ fontSize: '0.76rem', fontWeight: 600 }}
                onClick={resetCall}
                disabled={sending}
              >
                <RotateCcw size={13} /> Reset Call
              </button>
            </div>

            {/* Chat Transcript */}
            <div className="flex-grow-1 overflow-auto p-3 d-flex flex-column gap-3" style={{ background: '#fafafa' }}>
              {messages.length === 0 && (
                <div className="text-muted small text-center my-auto">
                  No greeting configured yet. Type a customer message below to test the agent response.
                </div>
              )}

              {messages.map((m, idx) => {
                const isCustomer = m.role === 'customer';
                const checks = m.checks || {};
                const canSaveFaq = !isCustomer && !m.isGreeting && (
                  checks.isDeferral || !m.ragUsed || (m.ragUsed && (!m.ragHits || m.ragHits.length === 0))
                );
                const ragOpen = Boolean(expandedRag[idx]);

                return (
                  <div
                    key={idx}
                    className={`d-flex flex-column ${isCustomer ? 'align-items-end' : 'align-items-start'}`}
                  >
                    <div
                      className="px-3 py-2.5 rounded-4 shadow-sm"
                      style={{
                        maxWidth: '88%',
                        background: isCustomer ? '#1e293b' : '#ffffff',
                        color: isCustomer ? '#ffffff' : '#0f172a',
                        border: isCustomer ? 'none' : '1px solid #e2e8f0',
                        fontSize: '0.88rem',
                        lineHeight: 1.45
                      }}
                    >
                      <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                        <span className="fw-bold" style={{ fontSize: '0.7rem', opacity: 0.72, textTransform: 'uppercase' }}>
                          {isCustomer ? 'Customer (You)' : (m.isGreeting ? 'Agent Greeting' : 'AI Agent')}
                        </span>
                        {!isCustomer && m.action === 'end_call' && (
                          <span className="badge bg-secondary-subtle text-secondary" style={{ fontSize: '0.68rem' }}>
                            end_call
                          </span>
                        )}
                        {!isCustomer && m.action === 'transfer_call' && (
                          <span className="badge bg-info-subtle text-info-emphasis" style={{ fontSize: '0.68rem' }}>
                            transfer_call
                          </span>
                        )}
                      </div>

                      <div>{m.text}</div>

                      {/* Per-Turn Telemetry Badges */}
                      {!isCustomer && !m.isGreeting && (
                        <div className="d-flex flex-wrap align-items-center gap-1.5 mt-2 pt-2 border-top" style={{ fontSize: '0.72rem' }}>
                          {checks.wordCount !== undefined && (
                            <span
                              className={`badge rounded-pill ${checks.tooLong ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success'}`}
                              style={{ fontWeight: 600 }}
                            >
                              {checks.wordCount} words {checks.tooLong ? '(Too long)' : '✓'}
                            </span>
                          )}

                          {m.ragUsed && (
                            <button
                              type="button"
                              onClick={() => setExpandedRag(prev => ({ ...prev, [idx]: !prev[idx] }))}
                              className={`badge rounded-pill border-0 d-inline-flex align-items-center gap-1 ${m.ragHits?.length ? 'bg-primary-subtle text-primary' : 'bg-warning-subtle text-warning-emphasis'}`}
                              style={{ cursor: 'pointer', fontWeight: 600 }}
                            >
                              <Database size={11} />
                              {m.ragHits?.length ? `RAG: ${m.ragHits.length} hit(s)` : 'RAG: 0 matches'}
                              {ragOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                            </button>
                          )}

                          {(checks.issues || []).filter(iss => iss.code !== 'turn_over_guideline' && iss.code !== 'turn_too_long').map((iss, j) => (
                            <span key={j} className="badge rounded-pill bg-warning-subtle text-warning-emphasis">
                              {iss.message}
                            </span>
                          ))}

                          {m.savedToKb ? (
                            <span className="badge rounded-pill bg-success-subtle text-success d-inline-flex align-items-center gap-1">
                              <CheckCircle2 size={11} /> Saved to {m.savedToKb}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openFaqSaver(idx, m)}
                              className="badge rounded-pill bg-light text-dark border d-inline-flex align-items-center gap-1"
                              style={{ cursor: 'pointer', fontWeight: 600 }}
                            >
                              <PlusCircle size={11} color="#EE5C06" /> {canSaveFaq ? 'Save Answer to KB / Train' : 'Train / Fix Reply'}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Expandable RAG Chunks Inspector */}
                      {ragOpen && m.ragUsed && (
                        <div className="mt-2 p-2 rounded-3 bg-light border" style={{ fontSize: '0.75rem' }}>
                          <div className="fw-semibold text-secondary mb-1">
                            Query: <span className="text-dark">"{m.ragQuery}"</span> ({m.ragSource})
                          </div>
                          {m.ragHits?.length ? m.ragHits.map((h, k) => (
                            <div key={k} className="p-1.5 bg-white border rounded-2 mb-1">
                              <div className="d-flex justify-content-between fw-bold text-dark">
                                <span>{h.kbName} · {h.title}</span>
                                <span className="text-success">{h.score}%</span>
                              </div>
                              <div className="text-secondary mt-0.5">{h.text}</div>
                            </div>
                          )) : (
                            <div className="text-warning-emphasis">No KB chunk matched — add this as an FAQ so the agent can answer directly.</div>
                          )}
                        </div>
                      )}

                      {/* Inline 1-Click Save Answer to KB Drawer */}
                      {faqEditorIdx === idx && (
                        <div className="mt-2 p-2.5 rounded-3 border bg-light" style={{ fontSize: '0.78rem' }}>
                          <div className="fw-bold text-dark mb-1.5 d-flex align-items-center gap-1">
                            <BookOpen size={13} color="#EE5C06" /> Save Exact Fact to Knowledge Base
                          </div>
                          <input
                            type="text"
                            className="form-control form-control-sm mb-1.5"
                            placeholder="Customer question..."
                            value={faqDraft.question}
                            onChange={(e) => setFaqDraft(prev => ({ ...prev, question: e.target.value }))}
                          />
                          <textarea
                            rows={2}
                            className="form-control form-control-sm mb-2"
                            placeholder="Exact verified dealership answer..."
                            value={faqDraft.answer}
                            onChange={(e) => setFaqDraft(prev => ({ ...prev, answer: e.target.value }))}
                          />
                          <div className="d-flex flex-wrap gap-2">
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={savingFaq}
                              onClick={() => saveMissingFaq(idx, m, { alsoTrainPrompt: true })}
                            >
                              {savingFaq ? 'Saving...' : 'Train KB + Prompt'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary"
                              disabled={savingFaq}
                              onClick={() => saveMissingFaq(idx, m, { alsoTrainPrompt: false })}
                            >
                              FAQ KB Only
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-light border"
                              onClick={() => setFaqEditorIdx(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {m.savedToKb && m.customerQuestion && (
                        <div className="mt-2">
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                            style={{ fontSize: '0.74rem' }}
                            onClick={() => sendTurn(m.customerQuestion)}
                            disabled={sending}
                          >
                            ↻ Re-test this question now
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="d-flex align-items-center gap-2 text-secondary small">
                  <span className="spinner-border spinner-border-sm" /> Simulating voice turn & checking RAG...
                </div>
              )}
            </div>

            {/* Quick Question Chips + Input */}
            <div className="p-2.5 border-top bg-white">
              <div className="d-flex flex-wrap gap-1.5 mb-2">
                {quickPrompts.map((q, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={sending}
                    onClick={() => sendTurn(q)}
                    className="btn btn-sm btn-light border rounded-pill"
                    style={{ fontSize: '0.72rem', fontWeight: 600 }}
                  >
                    {q}
                  </button>
                ))}
              </div>
              <div className="d-flex gap-2">
                <input
                  type="text"
                  className="form-control"
                  style={{ borderRadius: '10px', fontSize: '0.86rem' }}
                  placeholder="Type what a customer would say on the call..."
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      sendTurn();
                    }
                  }}
                  disabled={sending}
                />
                <button
                  type="button"
                  className="btn btn-primary d-inline-flex align-items-center gap-1"
                  style={{ borderRadius: '10px', fontWeight: 700 }}
                  onClick={() => sendTurn()}
                  disabled={sending || !input.trim()}
                >
                  <Send size={15} /> Send
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Automated Stress Pre-Flight Suite & Readiness Scorecard */}
        <div className="col-lg-5">
          <div className="border rounded-4 bg-white p-3 d-flex flex-column" style={{ minHeight: '560px' }}>
            <div className="d-flex justify-content-between align-items-start gap-2 mb-3">
              <div>
                <h6 className="fw-bold mb-0 text-dark">Pre-Flight Stress Suite</h6>
                <div className="text-secondary small" style={{ fontSize: '0.76rem' }}>
                  Stress-tests up to 9 real-call personas against script rules &amp; RAG KBs.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1.5 flex-shrink-0"
                style={{ borderRadius: '9px', fontWeight: 700 }}
                onClick={runPreFlightSuite}
                disabled={suiteLoading}
              >
                {suiteLoading ? (
                  <><span className="spinner-border spinner-border-sm" /> Running...</>
                ) : (
                  <><Play size={14} /> Run Pre-Flight</>
                )}
              </button>
            </div>

            {suiteResult && (
              <div className="mb-3">
                <div
                  className={`alert ${suiteResult.passedCount === suiteResult.totalScenarios ? 'alert-success' : 'alert-warning'} py-2 px-3 d-flex justify-content-between align-items-center mb-2`}
                  style={{ borderRadius: '10px', fontSize: '0.8rem' }}
                >
                  <span className="fw-bold">
                    {suiteResult.overallStatus} · Readiness {suiteResult.readinessScore ?? Math.round((suiteResult.passedCount / Math.max(1, suiteResult.totalScenarios)) * 100)}%
                  </span>
                  <span>{suiteResult.passedCount} / {suiteResult.totalScenarios} Passed</span>
                </div>
                {suiteResult.scorecard && (
                  <div className="d-flex flex-wrap gap-1">
                    {[
                      ['RAG Grounded', suiteResult.scorecard.ragGrounded],
                      ['Clean Exits', suiteResult.scorecard.cleanExits],
                      ['No Fake Bookings', suiteResult.scorecard.noFakeBookings],
                      ['No Phone Leaks', suiteResult.scorecard.noPhoneLeaks],
                      ['Short Turns', suiteResult.scorecard.turnBrevityOk]
                    ].map(([label, ok]) => (
                      <span
                        key={label}
                        className={`badge rounded-pill ${ok ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}`}
                        style={{ fontSize: '0.69rem' }}
                      >
                        {ok ? '✓' : '✕'} {label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="d-flex flex-column gap-2.5 flex-grow-1 overflow-auto">
              {!suiteResult && !suiteLoading && (
                <div className="p-3 rounded-3 bg-light border text-secondary small">
                  Click <strong>Run Pre-Flight</strong> to stress-test:
                  <ul className="mb-0 mt-2 ps-3">
                    <li><strong>Interested / Hesitation:</strong> Zero fake bookings &amp; reason discovery</li>
                    <li><strong>RAG &amp; U4 Multi-Question:</strong> Live KB lookup verification</li>
                    <li><strong>Barge-In (&ldquo;Ruko ek minute&rdquo;):</strong> Brief handback check</li>
                    <li><strong>Calendar Date vs Weekly-Off:</strong> No false Sunday denial</li>
                    <li><strong>Language Lock, Busy &amp; DNC:</strong> Script fidelity &amp; exits</li>
                  </ul>
                </div>
              )}

              {(suiteResult?.scenarios || []).map((sc) => {
                const isOpen = expandedScenario === sc.id;
                const badgeCls = sc.status === 'pass'
                  ? 'bg-success-subtle text-success'
                  : sc.status === 'error'
                    ? 'bg-danger-subtle text-danger'
                    : 'bg-warning-subtle text-warning-emphasis';

                return (
                  <div key={sc.id} className="border rounded-3 p-2.5 bg-light">
                    <button
                      type="button"
                      className="btn btn-link w-100 p-0 text-start text-decoration-none d-flex justify-content-between align-items-center"
                      onClick={() => setExpandedScenario(isOpen ? null : sc.id)}
                    >
                      <div className="d-flex align-items-center gap-2">
                        {sc.status === 'pass'
                          ? <CheckCircle2 size={16} color="#16a34a" />
                          : <AlertTriangle size={16} color="#d97706" />}
                        <span className="fw-bold text-dark" style={{ fontSize: '0.84rem' }}>{sc.title}</span>
                      </div>
                      <span className={`badge rounded-pill ${badgeCls}`} style={{ fontSize: '0.7rem' }}>
                        {sc.status === 'pass' ? 'PASS' : 'NEEDS REVIEW'} · {sc.avgWords}w avg
                      </span>
                    </button>

                    <div className="text-secondary mt-1" style={{ fontSize: '0.73rem' }}>
                      {sc.goal}
                    </div>

                    {sc.warnings?.length > 0 && (
                      <ul className="text-warning-emphasis mb-0 mt-1.5 ps-3" style={{ fontSize: '0.74rem' }}>
                        {sc.warnings.map((w, wi) => <li key={wi}>{w}</li>)}
                      </ul>
                    )}

                    {isOpen && (
                      <div className="mt-2 pt-2 border-top d-flex flex-column gap-1.5" style={{ fontSize: '0.75rem' }}>
                        {(sc.transcript || []).map((t, ti) => (
                          <div key={ti} className="p-1.5 rounded-2 bg-white border">
                            <span className="fw-bold">{t.role === 'customer' ? 'Customer: ' : 'Agent: '}</span>
                            <span>{t.text}</span>
                            {t.ragUsed && (
                              <span className="ms-1 badge bg-primary-subtle text-primary" style={{ fontSize: '0.65rem' }}>
                                RAG ({t.ragHits?.length || 0})
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
