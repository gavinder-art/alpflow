import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, X, Send, Undo2, Check, Stethoscope, PhoneCall, RefreshCw, BookOpen } from 'lucide-react';
import QuestionForm from './QuestionForm';
import { useJobPoller } from './useJobPoller';
import { aiRequest, newRequestId } from './api';
import { answerToText } from '../../config/agentBuilderQuestions';

const STAGE_TEXT = {
  queued: 'Starting…',
  starting: 'Starting…',
  reading: 'Reading your agent…',
  looking_up_calls: 'Looking up calls…',
  thinking: 'Working out the change…',
  retrying: 'Double-checking my edit…',
  checking: 'Checking the edit…',
  verifying: 'Verifying with a second review…',
  saving: 'Saving & syncing…'
};

function formatCallDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function CallLookupList({ calls }) {
  if (!calls?.length) return null;
  return (
    <div className="aih-calls">
      {calls.map((c, i) => (
        <div key={c.id || i} className="aih-call-card">
          <div className="aih-call-head">
            <span className="aih-call-title">{c.customerName || 'Customer'}{c.phone ? ` · ${c.phone}` : ''}</span>
            <span className="aih-call-status">{c.status || 'unknown'} · {Math.round(Number(c.duration || 0))}s</span>
          </div>
          {c.date && <div className="aih-call-meta">{formatCallDate(c.date)}</div>}
          {c.recordingUrl ? (
            <div className="aih-call-audio">
              <audio controls preload="none" src={c.recordingUrl} />
              <a href={c.recordingUrl} target="_blank" rel="noopener noreferrer" className="aih-call-link">Open recording</a>
            </div>
          ) : (
            <div className="aih-call-meta">No recording available</div>
          )}
        </div>
      ))}
    </div>
  );
}

function Changes({ changes }) {
  if (!changes?.length) return null;
  return (
    <div>
      {changes.slice(0, 6).map((c, i) => (
        <div key={i} className="aih-change">
          <div className="aih-change-label">
            {c.field === 'prompt' ? 'Prompt'
              : c.field === 'greeting' ? 'Greeting'
              : c.field === 'deliverables' ? 'Post-call questions'
              : (c.field === 'knowledge_bases' || c.field === 'kb_content') ? 'Knowledge Base'
              : c.field}
          </div>
          {c.before ? <div className="aih-before">{c.before}</div> : null}
          <div className="aih-after">{c.after || '(removed)'}</div>
        </div>
      ))}
      {changes.length > 6 && <div className="aih-sub" style={{ marginTop: 6 }}>+{changes.length - 6} more changes</div>}
    </div>
  );
}

function AskBlock({ msg, onSubmit, disabled }) {
  const [answers, setAnswers] = useState({});
  if (!msg.questions?.length) return null;
  const send = () => {
    const text = msg.questions
      .map(q => `${q.label}: ${answerToText(q, answers[q.id]) || '(no answer)'}`)
      .join('\n');
    onSubmit(text);
  };
  return (
    <div style={{ marginTop: 10 }}>
      <QuestionForm questions={msg.questions} answers={answers} onChange={setAnswers} disabled={disabled || msg.answered} />
      {!msg.answered && (
        <button type="button" className="btn btn-primary btn-sm mt-2" onClick={send} disabled={disabled}>
          Send answers
        </button>
      )}
    </div>
  );
}

export default function AiHelperDrawer({
  agentId,
  agent,
  isDirty,
  onSaveForm,
  onDiscardForm,
  onApplied,
  onClose,
  initialMessage = '',
  initialMode = 'chat',
  triggerKey = 0,
  docked = false
}) {
  const navigate = useNavigate();
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      kind: 'text',
      text: 'Hi! Tell me what to change in this agent, in plain words. For example: "the price is now ₹1,199", "add an FAQ that Sunday timings are 10 am to 2 pm", or "make the greeting shorter". If anything is unclear I will ask before changing it.'
    }
  ]);
  const [input, setInput] = useState(initialMessage);
  const [jobUrl, setJobUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [limits, setLimits] = useState(null);
  const sessionRef = useRef(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    aiRequest(`/api/ai-agent/config?agentId=${encodeURIComponent(agentId)}`)
      .then(c => {
        setLimits(c);
        if (c?.activeEditSession) sessionRef.current = c.activeEditSession.id;
      })
      .catch(() => {});
  }, [agentId]);

  const endSession = () => {
    const id = sessionRef.current;
    if (!id) return;
    sessionRef.current = null;
    aiRequest(`/api/ai-agent/sessions/${id}/end`, { method: 'POST', body: {} }).catch(() => {});
  };
  useEffect(() => () => endSession(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { endSession(); onClose(); };

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  useEffect(() => {
    if (triggerKey && initialMode && initialMode !== 'chat') {
      send(initialMessage || '', initialMode);
    } else if (initialMessage) {
      setInput(initialMessage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMessage, initialMode, triggerKey]);

  useEffect(() => {
    if (docked) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, docked]);

  const push = (m) => setMessages(prev => [...prev, m]);

  const history = () => messages
    .filter(m => m.text && (m.role === 'user' || m.kind !== 'error'))
    .slice(-8)
    .map(m => ({ role: m.role, text: m.text }));

  const onDone = (completedJob) => {
    setJobUrl(null);
    setBusy(false);
    if (completedJob.status !== 'succeeded') {
      push({ role: 'assistant', kind: 'error', text: completedJob.error || 'Something went wrong. Nothing was changed.' });
      return;
    }
    const r = completedJob.result || {};
    const calls = Array.isArray(r.calls) && r.calls.length ? r.calls : null;
    if (r.action === 'applied') {
      if (r.agent) onApplied(r.agent);
      push({ role: 'assistant', kind: 'applied', text: r.reply || 'Done.', changes: r.changes, versionId: r.versionId });
    } else if (r.action === 'confirm') {
      push({ role: 'assistant', kind: 'confirm', text: r.reply, changes: r.changes, jobId: completedJob.id });
    } else if (r.action === 'ask') {
      push({ role: 'assistant', kind: 'ask', text: r.reply, questions: r.questions || [], calls });
    } else if (r.action === 'conflict') {
      push({ role: 'assistant', kind: 'conflict', text: r.reply });
    } else {
      push({ role: 'assistant', kind: 'text', text: r.reply || 'Okay.', suggestRebuild: r.suggestRebuild, calls });
    }
  };

  const { job } = useJobPoller(jobUrl, { onDone });

  const send = async (text, mode = 'chat', { skipDirtyCheck = false, baseRevOverride = null } = {}) => {
    const message = String(text || '').trim();
    if (busy || savingForm || (!message && mode === 'chat')) return;
    if (!skipDirtyCheck && isDirty) {
      push({
        role: 'assistant',
        kind: 'dirty',
        text: 'You have unsaved changes in the form. Save or discard them first, so my change and yours do not overwrite each other.',
        pending: { text: message, mode }
      });
      return;
    }
    const label = message || (
      mode === 'check'
        ? 'Check this agent for problems.'
        : mode === 'learn_kb'
          ? 'Learn missing FAQs from recent calls for the Knowledge Base.'
          : 'Look at my recent calls and fix what is going wrong.'
    );
    push({ role: 'user', kind: 'text', text: label });
    setInput('');
    setBusy(true);
    try {
      const data = await aiRequest(`/api/agent/${agentId}/ai-helper`, {
        method: 'POST',
        body: { message, mode, history: history(), baseRev: baseRevOverride ?? agent?.content_rev, clientRequestId: newRequestId() }
      });
      if (data.session?.id) sessionRef.current = data.session.id;
      setJobUrl(`/api/agent/${agentId}/ai-helper/${data.job.id}`);
    } catch (err) {
      setBusy(false);
      push({ role: 'assistant', kind: err.status === 429 ? 'text' : 'error', text: err.message || 'Could not reach the AI helper.' });
    }
  };

  const resolveDirty = async (msg, action) => {
    if (busy || savingForm) return;
    setSavingForm(true);
    let baseRevOverride = null;
    try {
      if (action === 'save') {
        const res = await onSaveForm?.();
        if (res && res.ok === false) return;
        baseRevOverride = res?.contentRev || null;
      } else {
        onDiscardForm?.();
      }
      setMessages(prev => prev.filter(m => m !== msg));
    } finally {
      setSavingForm(false);
    }
    if (msg.pending) {
      await send(msg.pending.text, msg.pending.mode, { skipDirtyCheck: true, baseRevOverride });
    } else {
      push({
        role: 'assistant',
        kind: 'text',
        text: action === 'save' ? 'Form changes saved.' : 'Form changes discarded.'
      });
    }
  };

  const confirm = async (msg) => {
    setBusy(true);
    try {
      const data = await aiRequest(`/api/agent/${agentId}/ai-helper/${msg.jobId}/confirm`, { method: 'POST', body: {} });
      const r = data.result || {};
      if (r.agent) onApplied(r.agent);
      setMessages(prev => prev.map(m => m === msg ? { ...m, kind: 'text' } : m));
      push({ role: 'assistant', kind: 'applied', text: r.reply || 'Saved.', changes: r.changes, versionId: r.versionId });
    } catch (err) {
      push({ role: 'assistant', kind: 'error', text: err.message || 'Could not apply the change.' });
    } finally {
      setBusy(false);
    }
  };

  const undo = async (msg) => {
    setBusy(true);
    try {
      const data = await aiRequest(`/api/agent/${agentId}/versions/${msg.versionId}/restore`, {
        method: 'POST',
        body: { expectedRev: agent?.content_rev }
      });
      if (data.agent) onApplied(data.agent);
      setMessages(prev => prev.map(m => m === msg ? { ...m, undone: true } : m));
      push({ role: 'assistant', kind: 'text', text: 'Undone. The agent is back to how it was before that change.' });
    } catch (err) {
      push({
        role: 'assistant',
        kind: 'error',
        text: err.status === 409
          ? 'The agent changed after that edit, so I could not undo it safely. Reload the page and check version history.'
          : (err.message || 'Could not undo.')
      });
    } finally {
      setBusy(false);
    }
  };

  const answerQuestions = (msg, text) => {
    setMessages(prev => prev.map(m => m === msg ? { ...m, answered: true } : m));
    send(text);
  };

  return (
    <>
      <div className={`aih-backdrop${docked ? ' aih-backdrop-docked' : ''}`} onClick={close} aria-hidden="true" />
      <aside className={`aih-drawer${docked ? ' aih-docked' : ''}`} role={docked ? 'complementary' : 'dialog'} aria-label="AI helper">
        <div className="aih-head">
          <div>
            <h2><Sparkles size={15} color="#EE5C06" /> AI Helper</h2>
            <div className="aih-sub">
              Edits save & sync directly, with Undo.
              {limits?.editSessions && !limits.editSessions.unlimited
                ? ` (${limits.editSessions.remaining} of ${limits.editSessions.limit} left today)`
                : ''}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-light p-1"
            onClick={close}
            aria-label="Close AI helper"
            style={{ width: 30, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="aih-body" ref={bodyRef} aria-live="polite">
          {messages.map((m, i) => (
            <div key={i} className={`aih-msg ${m.role === 'user' ? 'aih-msg-user' : m.kind === 'error' ? 'aih-msg-error' : 'aih-msg-ai'}`}>
              {m.text}
              {m.calls?.length ? <CallLookupList calls={m.calls} /> : null}
              {(m.kind === 'applied' || m.kind === 'confirm') && <Changes changes={m.changes} />}
              {m.kind === 'ask' && <AskBlock msg={m} disabled={busy} onSubmit={(t) => answerQuestions(m, t)} />}
              {m.kind === 'applied' && (
                <div className="aih-actions">
                  <span className="aih-sub d-inline-flex align-items-center gap-1"><Check size={13} /> Saved</span>
                  {m.versionId && !m.undone && (
                    <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1" onClick={() => undo(m)} disabled={busy}>
                      <Undo2 size={13} /> Undo
                    </button>
                  )}
                  {m.undone && <span className="aih-sub">Undone</span>}
                </div>
              )}
              {m.kind === 'confirm' && (
                <div className="aih-actions">
                  <button type="button" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1" onClick={() => confirm(m)} disabled={busy}>
                    <Check size={13} /> Apply this change
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => setMessages(prev => prev.map(x => x === m ? { ...x, kind: 'text' } : x))}
                    disabled={busy}
                  >
                    Don't apply
                  </button>
                </div>
              )}
              {m.kind === 'dirty' && (
                <div className="aih-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => resolveDirty(m, 'save')} disabled={busy || savingForm}>
                    {savingForm ? 'Saving…' : 'Save my changes'}
                  </button>
                  <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => resolveDirty(m, 'discard')} disabled={busy || savingForm}>
                    Discard them
                  </button>
                </div>
              )}
              {m.kind === 'conflict' && (
                <div className="aih-actions">
                  <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1" onClick={() => window.location.reload()}>
                    <RefreshCw size={13} /> Reload
                  </button>
                </div>
              )}
              {m.suggestRebuild && (
                <div className="aih-actions">
                  <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1" onClick={() => navigate('/admin/agents/create')}>
                    <Sparkles size={13} /> Build a new agent with AI
                  </button>
                </div>
              )}
            </div>
          ))}
          {busy && (
            <div className="aih-thinking">
              <span className="spinner-border spinner-border-sm" style={{ width: 14, height: 14 }} />
              {STAGE_TEXT[job?.stage] || 'Working…'}
            </div>
          )}
        </div>

        <div className="aih-quick">
          <button type="button" onClick={() => send('', 'check')} disabled={busy}>
            <Stethoscope size={12} /> Check this agent
          </button>
          <button type="button" onClick={() => send('', 'fix_calls')} disabled={busy}>
            <PhoneCall size={12} /> Fix from my recent calls
          </button>
          <button type="button" onClick={() => send('', 'learn_kb')} disabled={busy}>
            <BookOpen size={12} /> Learn FAQs from calls
          </button>
        </div>
        <div className="aih-input">
          <textarea
            className="form-control"
            style={{ borderRadius: '10px', fontSize: '0.84rem' }}
            rows={2}
            value={input}
            placeholder="What should I change?"
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            disabled={busy}
          />
          <button
            type="button"
            className="btn btn-primary d-inline-flex align-items-center justify-content-center"
            style={{ borderRadius: '10px', height: 42, width: 42 }}
            onClick={() => send(input)}
            disabled={busy || !input.trim()}
            aria-label="Send"
          >
            <Send size={15} />
          </button>
        </div>
      </aside>
    </>
  );
}
