import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ArrowLeft, Sparkles, Check, AlertCircle, Gift, PencilLine, RotateCcw, Bot } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AGENT_OEMS, AGENT_USE_CASES } from '../../config/constants';
import QuestionForm from './QuestionForm';
import BuilderKnowledgePicker from './BuilderKnowledgePicker';
import { useJobPoller } from './useJobPoller';
import { aiRequest, newRequestId, safeStorage } from './api';
import {
  UNIVERSAL_QUESTION_GROUPS,
  UNIVERSAL_QUESTIONS,
  answerProblems,
  answerToText,
  isQuestionVisible,
  resolveQuestion,
  pruneAnswers
} from '../../config/agentBuilderQuestions';

const STEPS = [
  { id: 'basics', label: 'About the agent' },
  { id: 'followups', label: 'A few more details' },
  { id: 'review', label: 'Review' },
  { id: 'building', label: 'Building' }
];

const BUILD_STAGES = [
  { id: 'planning', label: 'Planning the call and what to capture' },
  { id: 'writing', label: 'Writing the conversation' },
  { id: 'checking', label: 'Checking quality against real-call lessons' },
  { id: 'saving', label: 'Creating & syncing your agent' }
];

const stageIndex = (stage) => {
  if (!stage || stage === 'queued' || stage === 'starting') return -1;
  if (stage === 'rewriting' || stage === 'tightening') return 1;
  if (stage === 'needs_input') return 2;
  const i = BUILD_STAGES.findIndex(s => s.id === stage);
  return i === -1 ? 0 : i;
};

const DEFAULT_ANSWERS = {
  call_direction: 'outbound',
  language: 'Hindi',
  voice_gender: 'female',
  tone: 'warm',
  handoff: 'team_callback'
};

const DEFAULT_META = {
  agent_name: '',
  oem: '',
  use_case: '',
  user_id: '',
  calling_number_type: 'general',
  calling_number: ''
};

export default function AgentBuildWizard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const draftKey = `alpflow_ai_build_draft_${user?.id || 'anon'}`;

  const [step, setStep] = useState('basics');
  const [alpflowMeta, setAlpflowMeta] = useState(DEFAULT_META);
  const [answers, setAnswersRaw] = useState(DEFAULT_ANSWERS);
  const setAnswers = (next) => setAnswersRaw(prev => pruneAnswers(typeof next === 'function' ? next(prev) : next));
  const [followUps, setFollowUps] = useState([]);
  const [followAnswers, setFollowAnswers] = useState({});
  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [round, setRound] = useState(0);
  const [errors, setErrors] = useState({});
  const [metaErrors, setMetaErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [config, setConfig] = useState(null);
  const [jobUrl, setJobUrl] = useState(null);
  const [pollKey, setPollKey] = useState(0);
  const [failedJob, setFailedJob] = useState(null);
  const [requestId, setRequestId] = useState(newRequestId);
  const [sessionActive, setSessionActive] = useState(false);
  const [gapAnswers, setGapAnswers] = useState({});
  const [gapBusy, setGapBusy] = useState(false);
  const [gapError, setGapError] = useState(null);

  const [users, setUsers] = useState([]);
  const [callingNumbers, setCallingNumbers] = useState([]);

  useEffect(() => {
    axios.get('/api/users', { withCredentials: true })
      .then(res => {
        const rawUsers = Array.isArray(res.data) ? res.data : (res.data?.data || []);
        setUsers(rawUsers.filter(u => (u.role || '').toUpperCase() !== 'SUPERADMIN'));
      })
      .catch(() => {});

    axios.get('/api/admin/settings', { withCredentials: true })
      .then(res => {
        const data = res.data?.data || res.data || {};
        setCallingNumbers(Array.isArray(data.calling_numbers) ? data.calling_numbers : []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const draft = safeStorage.get(draftKey);
    if (draft?.answers) {
      setAnswers({ ...DEFAULT_ANSWERS, ...draft.answers });
      if (draft.alpflowMeta) setAlpflowMeta({ ...DEFAULT_META, ...draft.alpflowMeta });
      setFollowUps(draft.followUps || []);
      setFollowAnswers(draft.followAnswers || {});
      setKnowledgeBases(Array.isArray(draft.knowledgeBases) ? draft.knowledgeBases : []);
      setRound(draft.round || 0);
      if (draft.step && draft.step !== 'building') setStep(draft.step);
    }
    aiRequest('/api/ai-agent/config')
      .then(c => {
        setConfig(c);
        if (c?.activeBuildSession) setSessionActive(true);
      })
      .catch(() => setConfig({ enabled: true, builds: null }));

    const jobParam = new URLSearchParams(window.location.search).get('job');
    if (jobParam) {
      setJobUrl(`/api/ai-agent/builds/${jobParam}`);
      setStep('building');
    } else {
      aiRequest('/api/ai-agent/builds/active')
        .then(({ job }) => {
          if (job) {
            setJobUrl(`/api/ai-agent/builds/${job.id}`);
            setStep('building');
          }
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  useEffect(() => {
    if (step === 'building') return;
    safeStorage.set(draftKey, { alpflowMeta, answers, followUps, followAnswers, knowledgeBases, round, step });
  }, [draftKey, alpflowMeta, answers, followUps, followAnswers, knowledgeBases, round, step]);

  const skipToManual = () => navigate('/admin/agents/create?manual=1');

  const followUpPayload = () => followUps
    .filter(q => isQuestionVisible(q, followAnswers))
    .map(q => ({ id: q.id, label: q.label, answer: answerToText(q, followAnswers[q.id]) }));

  const validateBasics = () => {
    const mErrs = {};
    if (!alpflowMeta.oem || !alpflowMeta.oem.trim()) mErrs.oem = 'Please select an OEM.';
    if (!alpflowMeta.use_case || !alpflowMeta.use_case.trim()) mErrs.use_case = 'Please select a Use Case.';
    setMetaErrors(mErrs);

    const errs = answerProblems(UNIVERSAL_QUESTIONS, answers);
    if (answers.handoff === 'transfer') {
      const phone = String(answers.handoff_phone || '').trim();
      if (!/^\+?[1-9]\d{7,14}$/.test(phone.replace(/[\s-]/g, ''))) {
        errs.handoff_phone = 'Enter the number with country code, e.g. +919876543210.';
      }
    }
    setErrors(errs);

    if (Object.keys(mErrs).length) {
      document.getElementById('alpflow-assignment-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    if (Object.keys(errs).length) {
      const first = document.getElementById(`q-${Object.keys(errs)[0]}`) || document.getElementById(`q-${Object.keys(errs)[0]}-label`);
      first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    return true;
  };

  const validateFollowUps = () => {
    const errs = answerProblems(followUps, followAnswers);
    setErrors(errs);
    if (Object.keys(errs).length) {
      const first = document.getElementById(`q-${Object.keys(errs)[0]}`) || document.getElementById(`q-${Object.keys(errs)[0]}-label`);
      first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    return true;
  };

  const goFollowUps = async () => {
    if (!validateBasics()) return;
    setMessage(null);
    if (followUps.length && round > 0) {
      setStep('followups');
      window.scrollTo(0, 0);
      return;
    }
    setBusy(true);
    const kbPayload = knowledgeBases.map(({ knowledge_base_id, enabled, priority, usage_hint }) => ({ knowledge_base_id, enabled, priority, usage_hint }));
    try {
      const data = await aiRequest('/api/ai-agent/follow-ups', { method: 'POST', body: { answers, knowledge_bases: kbPayload } });
      setSessionActive(true);
      setFollowUps(data.questions || []);
      setRound(1);
      setStep(data.questions?.length ? 'followups' : 'review');
      window.scrollTo(0, 0);
    } catch (err) {
      if (err.code === 'AI_DISABLED' || err.code === 'DAILY_LIMIT') {
        setMessage({ kind: 'warn', text: err.message });
        return;
      }
      setMessage({ kind: 'error', text: err.message || 'Could not prepare the next questions. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  const goReview = async () => {
    if (!validateFollowUps()) return;
    setMessage(null);
    if (round === 1) {
      setBusy(true);
      const kbPayload = knowledgeBases.map(({ knowledge_base_id, enabled, priority, usage_hint }) => ({ knowledge_base_id, enabled, priority, usage_hint }));
      try {
        const data = await aiRequest('/api/ai-agent/follow-ups', {
          method: 'POST',
          body: { answers, previous: followUpPayload(), knowledge_bases: kbPayload }
        });
        const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const known = new Set(followUps.flatMap(q => [q.id, norm(q.label)]));
        const fresh = (data.questions || []).filter(q => !known.has(q.id) && !known.has(norm(q.label)));
        if (fresh.length) {
          setFollowUps(prev => [...prev, ...fresh]);
          setRound(2);
          setMessage({ kind: 'info', text: 'Just a couple more questions so the agent never has to guess.' });
          return;
        }
        setRound(2);
      } catch {
        setRound(2);
      } finally {
        setBusy(false);
      }
    }
    setStep('review');
    window.scrollTo(0, 0);
  };

  const startBuild = async () => {
    setBusy(true);
    setMessage(null);
    setFailedJob(null);
    const kbPayload = knowledgeBases.map(({ knowledge_base_id, enabled, priority, usage_hint }) => ({ knowledge_base_id, enabled, priority, usage_hint }));
    try {
      const data = await aiRequest('/api/ai-agent/builds', {
        method: 'POST',
        body: {
          answers,
          followUps: followUpPayload(),
          knowledge_bases: kbPayload,
          alpflowMeta,
          clientRequestId: requestId
        }
      });
      setJobUrl(`/api/ai-agent/builds/${data.job.id}`);
      setPollKey(k => k + 1);
      setStep('building');
      window.scrollTo(0, 0);
    } catch (err) {
      const text = err.status === 429 || err.status === 409 ? err.message : (err.message || 'Could not start building. Please try again.');
      setMessage({ kind: err.status === 429 ? 'warn' : 'error', text });
    } finally {
      setBusy(false);
    }
  };

  const submitGaps = async (skip = false) => {
    if (!job?.id || gapBusy) return;
    setGapBusy(true);
    setGapError(null);
    try {
      await aiRequest(`/api/ai-agent/builds/${job.id}/answers`, {
        method: 'POST',
        body: { answers: gapAnswers, skip }
      });
      setGapAnswers({});
      setPollKey(k => k + 1);
      setStep('building');
    } catch (err) {
      setGapError(err.message || 'Could not continue the build.');
    } finally {
      setGapBusy(false);
    }
  };

  const onBuildDone = async (completedJob) => {
    if (completedJob.status !== 'succeeded' || !completedJob.agentId) {
      setFailedJob(completedJob);
      setJobUrl(null);
      setRequestId(newRequestId());
      return;
    }
    safeStorage.set(`alpflow_ai_build_result_${completedJob.agentId}`, completedJob.result || {}, 'session');
    safeStorage.remove(draftKey);
    navigate(`/admin/agents/edit/${completedJob.agentId}`, { replace: true });
  };

  const { job, error: pollError } = useJobPoller(jobUrl, { onDone: onBuildDone, pollKey });

  const builds = config?.builds;
  const limitReached = Boolean(builds && !builds.unlimited && builds.remaining === 0 && !sessionActive);
  const limitText = !builds ? null
    : builds.unlimited ? 'Agent builds are unlimited on your SuperAdmin account.'
    : `Free today: ${builds.remaining} of ${builds.limit} agent build${builds.limit === 1 ? '' : 's'} left. Resets at midnight.`;

  const activeStep = step === 'building' ? 'building' : step;
  const stepPos = STEPS.findIndex(s => s.id === activeStep);

  const selectedUserEmail = useMemo(() => {
    if (!alpflowMeta.user_id) return 'Unassigned (Global)';
    return users.find(u => u.id === alpflowMeta.user_id)?.email || alpflowMeta.user_id;
  }, [alpflowMeta.user_id, users]);

  const reviewRows = useMemo(() => [
    { q: 'OEM / Manufacturer', a: alpflowMeta.oem },
    { q: 'CRM Use Case', a: alpflowMeta.use_case },
    ...(alpflowMeta.agent_name ? [{ q: 'Agent Display Name', a: alpflowMeta.agent_name }] : []),
    { q: 'Mapped Dealership User', a: selectedUserEmail },
    ...UNIVERSAL_QUESTIONS.map(q => resolveQuestion(q, answers)).filter(q => isQuestionVisible(q, answers)).map(q => ({ q: q.label, a: answerToText(q, answers[q.id]), step: 'basics' })),
    ...(knowledgeBases.length ? [{ q: 'Attached knowledge bases', a: knowledgeBases.map(k => `${k.name || k.knowledge_base_id}${k.usage_hint ? ` (${k.usage_hint})` : ''}`).join(', '), step: 'basics' }] : []),
    ...followUps.filter(q => isQuestionVisible(q, followAnswers)).map(q => ({ q: q.label, a: answerToText(q, followAnswers[q.id]), step: 'followups' }))
  ].filter(r => r.a), [alpflowMeta, selectedUserEmail, answers, knowledgeBases, followUps, followAnswers]);

  return (
    <div className="container-fluid pt-2 pb-4 px-xl-5" style={{ minHeight: '100vh', background: '#F9FAFB' }}>
      <div className="mx-auto" style={{ maxWidth: 920 }}>
        {/* Header Bar */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <div>
            <button
              type="button"
              onClick={() => navigate('/admin/agents')}
              className="btn btn-link p-0 text-decoration-none text-secondary d-inline-flex align-items-center gap-2 mb-2"
              style={{ fontSize: '0.85rem', fontWeight: 600 }}
            >
              <ArrowLeft size={16} /> Back to Telephony Agents
            </button>
            <div className="d-flex align-items-center gap-3">
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, #FF6B00 0%, #FF8800 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  boxShadow: '0 4px 12px rgba(255, 107, 0, 0.22)'
                }}
              >
                <Bot size={22} />
              </div>
              <div>
                <div className="d-flex align-items-center gap-2">
                  <h3 className="mb-0 text-dark fw-bold" style={{ fontSize: '1.35rem' }}>Build Voice Agent with AI</h3>
                  <span className="badge rounded-pill d-inline-flex align-items-center gap-1" style={{ background: '#FFF7ED', color: '#C2410C', border: '1px solid #FED7AA', fontSize: '0.72rem' }}>
                    <Sparkles size={11} /> AI Builder
                  </span>
                </div>
                <p className="text-secondary small mb-0 mt-1" style={{ fontSize: '0.8rem' }}>
                  Answer a few questions in plain words. AI generates the script, greeting & post-call capture and syncs directly with Vistara.
                </p>
              </div>
            </div>
          </div>

          {step !== 'building' && (
            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm px-3 py-2"
                style={{ borderRadius: '10px', fontWeight: 600 }}
                onClick={skipToManual}
              >
                Set up manually
              </button>
            </div>
          )}
        </div>

        {/* Stepper */}
        <ol className="stepper" aria-label="Build progress">
          {STEPS.map((s, i) => (
            <li key={s.id} style={{ display: 'contents' }}>
              <span className={`stepper-step${i === stepPos ? ' is-active' : i < stepPos ? ' is-done' : ''}`} aria-current={i === stepPos ? 'step' : undefined}>
                <span className="stepper-dot">{i < stepPos ? <Check size={11} aria-hidden="true" /> : i + 1}</span>
                {s.label}
              </span>
              {i < STEPS.length - 1 && <span className="stepper-line" aria-hidden="true" />}
            </li>
          ))}
        </ol>

        {config && config.enabled === false && (
          <div className="alert alert-warning d-flex align-items-center gap-2 mb-3" style={{ borderRadius: '12px' }}>
            <AlertCircle size={18} />
            <div>
              AI building is turned off right now in Admin Settings. You can still{' '}
              <button type="button" className="btn btn-link p-0 align-baseline fw-semibold" onClick={skipToManual}>set up the agent manually</button>.
            </div>
          </div>
        )}

        {message && (
          <div className={`alert alert-${message.kind === 'error' ? 'danger' : message.kind === 'warn' ? 'warning' : 'info'} d-flex align-items-center gap-2 mb-3`} style={{ borderRadius: '12px' }}>
            {message.kind === 'info' ? <Sparkles size={18} /> : <AlertCircle size={18} />}
            <div>{message.text}</div>
          </div>
        )}

        {step === 'basics' && (
          <div className="d-grid gap-3">
            {/* Alpflow Assignment Card */}
            <div id="alpflow-assignment-card" className="card border-0 shadow-sm p-4" style={{ borderRadius: '16px' }}>
              <h6 className="text-uppercase text-secondary fw-bold mb-3" style={{ fontSize: '0.75rem', letterSpacing: '0.05em' }}>
                Alpflow Assignment & Routing
              </h6>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label small fw-bold text-dark">
                    OEM (Manufacturer) <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select"
                    style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                    value={alpflowMeta.oem}
                    onChange={e => {
                      setAlpflowMeta({ ...alpflowMeta, oem: e.target.value });
                      if (metaErrors.oem) setMetaErrors(prev => ({ ...prev, oem: '' }));
                    }}
                    disabled={busy}
                  >
                    <option value="">Select OEM...</option>
                    {AGENT_OEMS.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                  {metaErrors.oem && <div className="aib-q-error">{metaErrors.oem}</div>}
                </div>

                <div className="col-md-6">
                  <label className="form-label small fw-bold text-dark">
                    CRM Use Case <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select"
                    style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                    value={alpflowMeta.use_case}
                    onChange={e => {
                      setAlpflowMeta({ ...alpflowMeta, use_case: e.target.value });
                      if (metaErrors.use_case) setMetaErrors(prev => ({ ...prev, use_case: '' }));
                    }}
                    disabled={busy}
                  >
                    <option value="">Select Use Case...</option>
                    {AGENT_USE_CASES.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                  {metaErrors.use_case && <div className="aib-q-error">{metaErrors.use_case}</div>}
                </div>

                <div className="col-md-6">
                  <label className="form-label small fw-bold text-dark">
                    Agent Display Name (optional)
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                    value={alpflowMeta.agent_name}
                    onChange={e => setAlpflowMeta({ ...alpflowMeta, agent_name: e.target.value })}
                    placeholder="Leave blank to auto-generate (e.g. Kadam Bajaj — Service)"
                    maxLength={90}
                    disabled={busy}
                  />
                </div>

                <div className="col-md-6">
                  <label className="form-label small fw-bold text-dark">
                    Mapped Dealership User (optional)
                  </label>
                  <select
                    className="form-select"
                    style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                    value={alpflowMeta.user_id}
                    onChange={e => setAlpflowMeta({ ...alpflowMeta, user_id: e.target.value })}
                    disabled={busy}
                  >
                    <option value="">Unassigned (Global)</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.email}{u.name ? ` (${u.name})` : ''}</option>
                    ))}
                  </select>
                </div>

                <div className="col-md-6">
                  <label className="form-label small fw-bold text-dark">Caller ID Mode</label>
                  <select
                    className="form-select"
                    style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                    value={alpflowMeta.calling_number_type}
                    onChange={e => setAlpflowMeta({ ...alpflowMeta, calling_number_type: e.target.value })}
                    disabled={busy}
                  >
                    <option value="general">General / Default Caller ID</option>
                    <option value="dedicated">Dedicated Calling Number</option>
                  </select>
                </div>

                {alpflowMeta.calling_number_type === 'dedicated' && (
                  <div className="col-md-6">
                    <label className="form-label small fw-bold text-dark">Dedicated Calling Number</label>
                    {callingNumbers.length > 0 ? (
                      <select
                        className="form-select"
                        style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                        value={alpflowMeta.calling_number}
                        onChange={e => setAlpflowMeta({ ...alpflowMeta, calling_number: e.target.value })}
                        disabled={busy}
                      >
                        <option value="">Select number...</option>
                        {callingNumbers.map(c => (
                          <option key={c.number} value={c.number}>{c.number}{c.label ? ` (${c.label})` : ''}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        className="form-control"
                        style={{ borderRadius: '10px', fontSize: '0.88rem' }}
                        value={alpflowMeta.calling_number}
                        onChange={e => setAlpflowMeta({ ...alpflowMeta, calling_number: e.target.value })}
                        placeholder="+9180XXXXXXXX"
                        disabled={busy}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>

            {UNIVERSAL_QUESTION_GROUPS.map((group) => (
              <div key={group.id} className="card border-0 shadow-sm p-4" style={{ borderRadius: '16px' }}>
                <h6 className="text-uppercase text-secondary fw-bold mb-3" style={{ fontSize: '0.75rem', letterSpacing: '0.05em' }}>
                  {group.title}
                </h6>
                <QuestionForm questions={group.questions} answers={answers} onChange={setAnswers} errors={errors} disabled={busy} />
                {group.id === 'data' && (
                  <BuilderKnowledgePicker selected={knowledgeBases} onChange={setKnowledgeBases} disabled={busy} />
                )}
              </div>
            ))}
          </div>
        )}

        {step === 'followups' && (
          <div className="card border-0 shadow-sm p-4" style={{ borderRadius: '16px' }}>
            <h5 className="fw-bold text-dark mb-1">
              A few details about {answerToText(UNIVERSAL_QUESTIONS.find((q) => q.id === 'business_name'), answers.business_name) || 'your business'}
            </h5>
            <p className="text-secondary small mb-4">These help the agent answer real customer questions without guessing.</p>
            <QuestionForm questions={followUps} answers={followAnswers} onChange={setFollowAnswers} errors={errors} disabled={busy} />
          </div>
        )}

        {step === 'review' && (
          <div className="d-grid gap-3">
            <div className="card border-0 shadow-sm p-4" style={{ borderRadius: '16px' }}>
              <h5 className="fw-bold text-dark mb-1">Ready to build</h5>
              <p className="text-secondary small mb-3">
                Check your answers. The agent will open in the editor once created and synced to Vistara (usually 30–60 seconds).
              </p>
              <dl className="aib-kv">
                {reviewRows.map((row, index) => (
                  <div key={index} style={{ display: 'contents' }}>
                    <dt>{row.q}</dt>
                    <dd>{row.a}</dd>
                  </div>
                ))}
              </dl>
              <div className="d-flex gap-2 mt-4">
                <button type="button" className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1" style={{ borderRadius: '8px' }} onClick={() => setStep('basics')}>
                  <PencilLine size={13} /> Edit answers
                </button>
                {followUps.length > 0 && (
                  <button type="button" className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1" style={{ borderRadius: '8px' }} onClick={() => setStep('followups')}>
                    <PencilLine size={13} /> Edit details
                  </button>
                )}
              </div>
            </div>

            <div className="alert alert-info d-flex align-items-center gap-2 mb-0" style={{ borderRadius: '12px' }}>
              <Gift size={18} />
              <div className="small">
                {sessionActive ? 'This build session is active; retrying does not start another session.' : limitText}
              </div>
            </div>

            {failedJob && (
              <div className="alert alert-danger d-flex align-items-center gap-2 mb-0" style={{ borderRadius: '12px' }}>
                <AlertCircle size={18} />
                <div><strong>The build failed:</strong> {failedJob.error || 'Please try again.'}</div>
              </div>
            )}
          </div>
        )}

        {step === 'building' && (
          <div className="card border-0 shadow-sm p-4 p-md-5 text-center" style={{ borderRadius: '16px' }} aria-live="polite">
            {failedJob ? (
              <div>
                <AlertCircle size={32} className="text-danger mb-2" />
                <h5 className="fw-bold text-dark">We couldn’t build the agent</h5>
                <p className="text-secondary small">{failedJob.error || 'Something went wrong. Please try again.'}</p>
                <div className="d-flex justify-content-center gap-2 mt-3">
                  <button type="button" className="btn btn-primary d-inline-flex align-items-center gap-1" style={{ borderRadius: '10px' }} onClick={() => setStep('review')}>
                    <RotateCcw size={14} /> Try again
                  </button>
                  <button type="button" className="btn btn-outline-secondary" style={{ borderRadius: '10px' }} onClick={skipToManual}>
                    Set up manually
                  </button>
                </div>
              </div>
            ) : pollError ? (
              <div>
                <AlertCircle size={32} className="text-danger mb-2" />
                <h5 className="fw-bold text-dark">Lost track of the build</h5>
                <p className="text-secondary small">Check the Telephony Agents list in a minute; if the agent is not there, try again.</p>
                <button type="button" className="btn btn-outline-secondary mt-2" style={{ borderRadius: '10px' }} onClick={() => navigate('/admin/agents')}>
                  Go to agents
                </button>
              </div>
            ) : job?.status === 'needs_input' ? (
              <div className="text-start mx-auto" style={{ maxWidth: 560 }}>
                <Sparkles size={28} style={{ color: '#EE5C06' }} />
                <h5 className="fw-bold text-dark mt-2 mb-1">One last check</h5>
                <p className="text-secondary small mb-3">
                  The AI noticed missing facts in your script. Fill them in so the agent never guesses on calls:
                </p>
                {(job.questions || []).map((q) => (
                  <div key={q.id} className="mb-3">
                    <label className="form-label small fw-bold text-dark" htmlFor={`gap-${q.id}`}>{q.question}</label>
                    <textarea
                      id={`gap-${q.id}`}
                      className="form-control"
                      style={{ borderRadius: '10px', fontSize: '0.86rem' }}
                      rows={2}
                      value={gapAnswers[q.id] || ''}
                      onChange={(e) => setGapAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="e.g. Delivery takes 2–3 days"
                      disabled={gapBusy}
                    />
                  </div>
                ))}
                {gapError && <div className="alert alert-danger py-2 px-3 small">{gapError}</div>}
                <div className="d-flex gap-2 mt-3 flex-wrap">
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ borderRadius: '10px', fontWeight: 600 }}
                    onClick={() => submitGaps(false)}
                    disabled={gapBusy || !(job.questions || []).some(q => String(gapAnswers[q.id] || '').trim())}
                  >
                    {gapBusy ? 'Resuming…' : 'Finish my agent'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    style={{ borderRadius: '10px' }}
                    onClick={() => submitGaps(true)}
                    disabled={gapBusy}
                  >
                    Skip and finish
                  </button>
                </div>
                <p className="text-muted mt-2 mb-0" style={{ fontSize: '0.76rem' }}>
                  Anything you skip makes the agent say “the team will confirm” instead of guessing.
                </p>
              </div>
            ) : (
              <div>
                <Sparkles size={30} style={{ color: '#EE5C06' }} />
                <h5 className="fw-bold text-dark mt-2 mb-1">Building your agent…</h5>
                <p className="text-secondary small mb-4">This usually takes under a minute. You can leave this page; the build keeps going.</p>
                <ol className="list-unstyled d-grid gap-2 mx-auto text-start" style={{ maxWidth: 360 }}>
                  {BUILD_STAGES.map((stage, index) => {
                    const position = stageIndex(job?.stage);
                    const state = index < position ? 'done' : index === position ? 'active' : 'todo';
                    return (
                      <li key={stage.id} className="d-flex align-items-center gap-2 small" style={{ color: state === 'todo' ? '#94a3b8' : '#0f172a', fontWeight: state === 'active' ? 600 : 400 }}>
                        <span
                          className="rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0"
                          style={{
                            width: 22,
                            height: 22,
                            border: `1px solid ${state === 'done' ? '#15803d' : state === 'active' ? '#EE5C06' : '#cbd5e1'}`,
                            background: state === 'done' ? '#15803d' : state === 'active' ? '#FFF7ED' : '#ffffff',
                            color: state === 'done' ? '#ffffff' : '#EE5C06'
                          }}
                        >
                          {state === 'done' ? <Check size={12} /> : state === 'active' ? <span className="spinner-border spinner-border-sm" style={{ width: 11, height: 11, borderWidth: 1.5 }} /> : null}
                        </span>
                        <span>{stage.label}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        )}
      </div>

      {step !== 'building' && (
        <footer className="build-footer">
          <div className="build-footer-inner">
            <div>
              {step !== 'basics' && (
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  style={{ borderRadius: '10px', fontWeight: 600 }}
                  onClick={() => setStep(step === 'review' ? (followUps.length ? 'followups' : 'basics') : 'basics')}
                  disabled={busy}
                >
                  Back
                </button>
              )}
            </div>
            <div className="d-flex align-items-center gap-3">
              {step === 'basics' && <span className="build-footer-note">{limitText ? `${limitText} ` : ''}Answers are saved locally on this browser.</span>}
              {step === 'basics' && (
                <button
                  type="button"
                  className="glass-btn-primary px-4 py-2"
                  style={{ borderRadius: '10px', fontWeight: 700 }}
                  onClick={goFollowUps}
                  disabled={busy || config?.enabled === false}
                >
                  {busy ? 'Preparing questions…' : 'Next'}
                </button>
              )}
              {step === 'followups' && (
                <button
                  type="button"
                  className="glass-btn-primary px-4 py-2"
                  style={{ borderRadius: '10px', fontWeight: 700 }}
                  onClick={goReview}
                  disabled={busy}
                >
                  {busy ? 'Checking details…' : 'Next'}
                </button>
              )}
              {step === 'review' && (
                <button
                  type="button"
                  className="glass-btn-primary px-4 py-2 d-inline-flex align-items-center gap-2"
                  style={{ borderRadius: '10px', fontWeight: 700 }}
                  onClick={startBuild}
                  disabled={busy || limitReached || config?.enabled === false}
                >
                  <Sparkles size={15} />
                  {busy ? 'Starting build…' : 'Build agent'}
                </button>
              )}
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
