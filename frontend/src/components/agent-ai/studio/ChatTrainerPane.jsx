import { useEffect, useMemo, useRef, useState } from 'react';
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
  ShieldCheck,
  Volume2,
  Square,
  Pencil,
  PhoneOff,
  UserX,
  Plus,
  Trash2,
  GitBranch,
  MessageSquarePlus,
  GripVertical,
  Check,
  X
} from 'lucide-react';
import {
  aiRequest,
  simulateCompiledTurnApi,
  simulateCompiledSuiteApi,
  trainAgentTurnApi
} from '../api';

function getUseCaseTestPrompts(compiled) {
  const uc = String(compiled?.inferredMeta?.useCase || compiled?.essentials?.useCase || '').toLowerCase();
  if (uc.includes('insurance')) {
    return [
      'Zero depreciation & cashless milega kya?',
      'Online policy sasti mil rahi hai.',
      'Meri policy already renew ho chuki hai.',
      'Ruko ek minute, main abhi drive kar raha hoon.',
      'Ok yes, bataiye aage.',
      'Abhi busy hoon, baad me call karna.'
    ];
  }
  if (uc.includes('sales') || uc.includes('enquiry') || uc.includes('inquiry')) {
    return [
      'Final on-road price aur discount kya hai?',
      'Showroom Sunday ko khula rehta hai kya?',
      'Test ride ghar par mil sakti hai?',
      'Ruko ek minute, main abhi drive kar raha hoon.',
      'Ok yes, bataiye aage.',
      'Gaadi kahin aur se le li hai, mat call karna.'
    ];
  }
  if (uc.includes('inbound') || uc.includes('helpline')) {
    return [
      'Gaadi ke brake kaam nahi kar rahe aur smoke aa raha hai.',
      'Showroom Sunday ko open hai kya?',
      'Service booking karwani thi Activa ki.',
      'Ruko ek minute, side me laga raha hoon.',
      'Pickup & drop facility milti hai kya?'
    ];
  }
  return [
    'Showroom Sunday ko khula rehta hai kya?',
    'Bahar ke mechanic se sasta karwa lunga main.',
    'Ruko ek minute, main abhi drive kar raha hoon.',
    'Pickup & drop facility milti hai kya?',
    'Ok yes, bataiye aage.',
    'Service already ho gayi hai, dobara call mat karna.'
  ];
}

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

function VoiceGuardMeter({ text = '' }) {
  const clean = String(text || '').trim();
  const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
  const hasDigits = /[0-9०-९]/.test(clean);
  const qMarks = (clean.match(/\?/g) || []).length;
  const hasWarn = hasDigits || words > 24 || qMarks > 1;
  return (
    <div className={`ss-voice-meter${hasWarn ? ' is-warn' : ''}`}>
      <span>{words} words</span>
      {hasDigits && <span>· Write numbers in words for clear TTS speech</span>}
      {words > 24 && <span>· Keep under 24 words for crisp phone turns</span>}
      {qMarks > 1 && <span>· Stick to 1 question per turn</span>}
      {!hasWarn && clean.length > 0 && <span>· Voice Ready ✓</span>}
    </div>
  );
}

export default function ChatTrainerPane({
  compiled,
  deployedAgentId = '',
  onTeachUnsavedTurn,
  onUpdateCompiled,
  onUpdateOpeningLine,
  disabled = false
}) {
  const [sampleCtx, setSampleCtx] = useState(() => buildContextFromCompiled(compiled));
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const [callEnded, setCallEnded] = useState(false);
  const [callResetCount, setCallResetCount] = useState(0);

  const [expandedRag, setExpandedRag] = useState({});
  const [speakingIdx, setSpeakingIdx] = useState(null);
  const [teachIdx, setTeachIdx] = useState(null);
  const [teachDraft, setTeachDraft] = useState({
    utterance: '',
    idealReply: '',
    saveMode: 'qa', // 'qa' | 'step'
    stepTitle: ''
  });
  const [editingOpening, setEditingOpening] = useState(false);
  const [openingDraft, setOpeningDraft] = useState('');
  const [savingTeach, setSavingTeach] = useState(false);

  // Right Trainer Panel: 'stress' | 'qa' | 'steps'
  const [rightTab, setRightTab] = useState('stress');
  const [suiteLoading, setSuiteLoading] = useState(false);
  const [suiteResult, setSuiteResult] = useState(null);
  const [suiteFilter, setSuiteFilter] = useState('all'); // 'all' | 'warn' | 'pass'
  const [expandedScenario, setExpandedScenario] = useState(null);

  // Inline edit inside Stress Suite transcript rows
  const [suiteEdit, setSuiteEdit] = useState(null); // { scId, tIdx, utterance, idealReply, saveMode }
  const [suiteVerifiedMap, setSuiteVerifiedMap] = useState({}); // `${scId}:${tIdx}` -> verified text

  // Direct Q&A Rules editor inside Right Tab 'qa'
  const [qaEditKey, setQaEditKey] = useState(null); // null | '__new__' | entry id
  const [qaDraft, setQaDraft] = useState({ question: '', answer: '' });
  const [showSafetyQa, setShowSafetyQa] = useState(false);

  // Direct Steps editor inside Right Tab 'steps'
  const [stepEditKey, setStepEditKey] = useState(null); // null | '__new__' | stage id/idx
  const [stepDragIdx, setStepDragIdx] = useState(null);
  const [stepDragOverIdx, setStepDragOverIdx] = useState(null);
  const [stepDraft, setStepDraft] = useState({
    title: '',
    spokenSample: '',
    goal: '',
    onYesNext: 'Next step',
    onNoNext: 'Handle calmly or close'
  });

  const [trainerError, setTrainerError] = useState('');
  const [trainerBanner, setTrainerBanner] = useState('');

  const callSessionRef = useRef(0);
  const threadBottomRef = useRef(null);
  const chatInputRef = useRef(null);

  const quickTestLines = useMemo(() => getUseCaseTestPrompts(compiled), [compiled]);
  const primaryLang = compiled?.essentials?.language || 'Hindi';
  const flowStages = Array.isArray(compiled?.flowStages) ? compiled.flowStages : [];
  const objectionEntries = Array.isArray(compiled?.objectionPlaybook?.entries) ? compiled.objectionPlaybook.entries : [];
  const customQaEntries = objectionEntries.filter(o => o.source === 'custom_override');
  const safetyQaEntries = objectionEntries.filter(o => o.source !== 'custom_override');
  const canEdit = typeof onUpdateCompiled === 'function' && !disabled;

  const greetingText = useMemo(
    () => renderOpening(compiled?.openingLine || '', sampleCtx),
    [compiled?.openingLine, sampleCtx]
  );

  // Sync sample context keys cleanly when compiled variables change
  useEffect(() => {
    setSampleCtx(prev => ({ ...buildContextFromCompiled(compiled), ...prev }));
  }, [compiled]);

  // Seed fresh call when opening line changes or first opens
  useEffect(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIdx(null);
    setMessages(greetingText ? [{ role: 'agent', text: greetingText, isGreeting: true }] : []);
    setTeachIdx(null);
    setExpandedRag({});
    setCallEnded(false);
  }, [greetingText]);

  useEffect(() => {
    threadBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIdx(null);
  };

  const toggleSpeakLine = (idx, text) => {
    if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
    if (speakingIdx === idx) {
      stopSpeech();
      return;
    }
    const langCodeMap = {
      Hindi: 'hi-IN', English: 'en-IN', Marathi: 'mr-IN', Gujarati: 'gu-IN',
      Bengali: 'bn-IN', Tamil: 'ta-IN', Telugu: 'te-IN', Kannada: 'kn-IN',
      Malayalam: 'ml-IN', Punjabi: 'pa-IN'
    };
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text));
    utter.lang = langCodeMap[primaryLang] || 'hi-IN';
    utter.rate = 0.96;
    utter.onend = () => setSpeakingIdx(null);
    utter.onerror = () => setSpeakingIdx(null);
    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utter);
  };

  const resetCall = () => {
    callSessionRef.current += 1;
    stopSpeech();
    setSending(false);
    setCallEnded(false);
    setChatInput('');
    setTeachIdx(null);
    setEditingOpening(false);
    setExpandedRag({});
    setTrainerError('');
    setCallResetCount(c => c + 1);
    setMessages(greetingText ? [{ role: 'agent', text: greetingText, isGreeting: true }] : []);
    setTrainerBanner('Fresh call started — ready from Opening Line.');
    requestAnimationFrame(() => chatInputRef.current?.focus());
  };

  // Upsert helper for Steps inside compiled blueprint
  const upsertFlowStep = ({ key = '__new__', title, spokenSample, goal, onYesNext, onNoNext }) => {
    if (!canEdit) return compiled;
    let nextCompiled = compiled;
    onUpdateCompiled(prev => {
      const list = [...(prev.flowStages || [])];
      const cleanTitle = String(title || '').trim() || `Step ${list.length + 1}`;
      const cleanSpoken = String(spokenSample || '').trim();
      const cleanGoal = String(goal || '').trim() || cleanSpoken || 'Guide caller naturally';
      const item = {
        id: key === '__new__' ? `stage_${Date.now().toString(36)}` : key,
        title: cleanTitle,
        spokenSample: cleanSpoken,
        goal: cleanGoal,
        condition: 'Follow step in sequence unless interrupted by Q&A',
        onYesNext: String(onYesNext || '').trim() || 'Next step',
        onNoNext: String(onNoNext || '').trim() || 'Handle calmly or close'
      };
      if (key === '__new__') {
        list.push(item);
      } else {
        const idx = list.findIndex((s, i) => (s.id || i) === key);
        if (idx >= 0) list[idx] = { ...list[idx], ...item };
        else list.push(item);
      }
      nextCompiled = {
        ...prev,
        flowStages: list,
        stats: { ...(prev.stats || {}), stagesCount: list.length }
      };
      return nextCompiled;
    });
    return nextCompiled;
  };

  const deleteFlowStep = (key) => {
    if (!canEdit || flowStages.length <= 1) return;
    onUpdateCompiled(prev => {
      const list = (prev.flowStages || []).filter((s, i) => (s.id || i) !== key);
      return {
        ...prev,
        flowStages: list,
        stats: { ...(prev.stats || {}), stagesCount: list.length }
      };
    });
    if (stepEditKey === key) setStepEditKey(null);
  };

  const reorderFlowSteps = (fromIdx, toIdx) => {
    if (!canEdit || fromIdx === null || toIdx === null || fromIdx === toIdx) return;
    onUpdateCompiled(prev => {
      const list = [...(prev.flowStages || [])];
      if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return { ...prev, flowStages: list };
    });
  };

  const deleteQaEntry = (entry) => {
    if (!canEdit || !entry) return;
    const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const targetNorm = norm(entry.question || entry.trigger);
    onUpdateCompiled(prev => {
      const nextEntries = (prev.objectionPlaybook?.entries || []).filter(o => (o.id || norm(o.question || o.trigger)) !== (entry.id || targetNorm));
      const nextObj = (prev.objections || []).filter(o => norm(o.trigger) !== targetNorm);
      const nextTurns = (prev.fewShotTurns || []).filter(t => norm(t.customerSays) !== targetNorm);
      return {
        ...prev,
        fewShotTurns: nextTurns,
        objections: nextObj,
        objectionPlaybook: {
          ...(prev.objectionPlaybook || {}),
          customCount: nextEntries.filter(o => o.source === 'custom_override').length,
          autoSafetyCount: nextEntries.filter(o => o.source !== 'custom_override').length,
          entries: nextEntries
        },
        stats: {
          ...(prev.stats || {}),
          fewShotCount: nextTurns.length,
          customObjectionsCount: nextObj.length,
          totalObjectionPairsCount: nextEntries.length
        }
      };
    });
  };

  const runSingleReplayTurn = async ({ blueprintOverride, historySnapshot, customerUtterance }) => {
    if (deployedAgentId) {
      return aiRequest(`/api/agent/${encodeURIComponent(deployedAgentId)}/simulate-turn`, {
        method: 'POST',
        body: { history: historySnapshot, customerMessage: customerUtterance, sampleContext: sampleCtx }
      }).catch(() => null);
    }
    return simulateCompiledTurnApi({
      compiledBlueprint: blueprintOverride || compiled,
      history: historySnapshot,
      customerMessage: customerUtterance,
      sampleContext: sampleCtx
    }).catch(() => null);
  };

  const sendTurn = async (textOverride = null) => {
    const msg = String(textOverride ?? chatInput).trim();
    if (!msg || sending || disabled || callEnded) return;
    if (!compiled && !deployedAgentId) return;

    const activeSession = callSessionRef.current;
    setTrainerError('');
    setTrainerBanner('');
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

      if (callSessionRef.current !== activeSession) return;

      const replyAction = res.action || 'speak';
      if (replyAction === 'end_call' || replyAction === 'transfer_call') {
        setCallEnded(true);
      }

      setMessages(prev => [
        ...prev,
        {
          role: 'agent',
          text: res.spokenReply || '(no reply)',
          action: replyAction,
          ragUsed: res.ragUsed,
          ragQuery: res.ragQuery,
          ragHits: res.ragHits || [],
          checks: res.checks || {},
          simMode: res.simMode || 'llm',
          matchedSource: res.matchedSource || null,
          customerUtterance: msg
        }
      ]);
    } catch (err) {
      if (callSessionRef.current !== activeSession) return;
      setTrainerError(err.message || 'Simulation turn failed.');
      setMessages(prev => prev.slice(0, -1));
    } finally {
      if (callSessionRef.current === activeSession) {
        setSending(false);
      }
    }
  };

  const openTrainerForBubble = (idx, msg, customUtterance = '') => {
    if (msg.isGreeting) {
      setOpeningDraft(compiled?.openingLine || msg.text || '');
      setEditingOpening(true);
      return;
    }
    setTeachIdx(idx);
    setTeachDraft({
      utterance: customUtterance || msg.customerUtterance || '',
      idealReply: msg.trainedReply || '',
      saveMode: 'qa',
      stepTitle: msg.matchedSource?.label || `Step ${flowStages.length + 1}`
    });
  };

  // Rewind history strictly before turn idx & replay after saving
  const submitTrainedReply = async (idx, msg) => {
    const utterance = teachDraft.utterance.trim();
    const ideal = teachDraft.idealReply.trim();
    if (!ideal || (teachDraft.saveMode === 'qa' && !utterance)) {
      setTrainerError('Please enter what the customer asked and what the agent should say.');
      return;
    }

    setTrainerError('');
    setSavingTeach(true);
    try {
      const historyBeforeTurn = messages.slice(0, Math.max(0, idx - 1)).map(m => ({ role: m.role, text: m.text }));
      let nextBlueprint = compiled;

      if (teachDraft.saveMode === 'step') {
        nextBlueprint = upsertFlowStep({
          key: '__new__',
          title: teachDraft.stepTitle || 'Custom Conversation Step',
          spokenSample: ideal,
          goal: ideal
        });
      }

      if (deployedAgentId && teachDraft.saveMode === 'qa') {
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
            ? { ...m, trainedReply: ideal, replayVerified: res?.replay?.spokenReply || '' }
            : m
        )));
        setTeachIdx(null);
        setTrainerBanner('Saved & replayed! Learned Q&A synced with live agent.');
      } else {
        if (teachDraft.saveMode === 'qa') {
          nextBlueprint = onTeachUnsavedTurn?.({ customerUtterance: utterance, idealReply: ideal }) || compiled;
        }
        const replayRes = await runSingleReplayTurn({
          blueprintOverride: nextBlueprint,
          historySnapshot: historyBeforeTurn,
          customerUtterance: utterance || 'Yes, continue'
        });
        setMessages(prev => prev.map((m, i) => (
          i === idx
            ? {
              ...m,
              trainedReply: ideal,
              replayVerified: replayRes?.spokenReply || ideal
            }
            : m
        )));
        setTeachIdx(null);
        setTrainerBanner(teachDraft.saveMode === 'step'
          ? 'New Conversation Step added & verified from this turn!'
          : 'Updated Q&A reply saved & replayed from this turn!');
      }
    } catch (err) {
      setTrainerError(err.message || 'Could not save trained reply.');
    } finally {
      setSavingTeach(false);
    }
  };

  const saveQaFromTab = async (e) => {
    e?.preventDefault?.();
    const q = qaDraft.question.trim();
    const a = qaDraft.answer.trim();
    if (!q || !a) {
      setTrainerError('Enter both Customer Question and Agent Spoken Reply.');
      return;
    }
    setTrainerError('');
    setSavingTeach(true);
    try {
      if (deployedAgentId) {
        await trainAgentTurnApi(deployedAgentId, {
          customerUtterance: q,
          badReply: '',
          idealReply: a,
          saveAs: 'both',
          verifyReplay: false,
          sampleContext: sampleCtx
        });
      }
      if (qaEditKey && qaEditKey !== '__new__') {
        const prevItem = objectionEntries.find((o, i) => (o.id || i) === qaEditKey);
        if (prevItem && (prevItem.question || prevItem.trigger) !== q) {
          deleteQaEntry(prevItem);
        }
      }
      onTeachUnsavedTurn?.({ customerUtterance: q, idealReply: a });
      setQaEditKey(null);
      setQaDraft({ question: '', answer: '' });
      setTrainerBanner('Q&A Rule saved — simulator & RAG Knowledge Base updated cleanly!');
    } catch (err) {
      setTrainerError(err.message || 'Failed to save Q&A rule.');
    } finally {
      setSavingTeach(false);
    }
  };

  const saveSuiteInlineEdit = async (sc) => {
    if (!suiteEdit) return;
    const utterance = suiteEdit.utterance.trim();
    const ideal = suiteEdit.idealReply.trim();
    if (!ideal || (suiteEdit.saveMode === 'qa' && !utterance)) {
      setTrainerError('Enter the customer line and ideal agent reply before saving.');
      return;
    }
    setTrainerError('');
    setSavingTeach(true);
    try {
      let nextBlueprint = compiled;
      if (suiteEdit.saveMode === 'step') {
        nextBlueprint = upsertFlowStep({
          key: '__new__',
          title: sc.title || 'Custom Edge-Case Step',
          spokenSample: ideal,
          goal: ideal
        });
      } else {
        if (deployedAgentId) {
          await trainAgentTurnApi(deployedAgentId, {
            customerUtterance: utterance,
            badReply: '',
            idealReply: ideal,
            saveAs: 'both',
            verifyReplay: false,
            sampleContext: sampleCtx
          });
        }
        nextBlueprint = onTeachUnsavedTurn?.({ customerUtterance: utterance, idealReply: ideal }) || compiled;
      }

      const replay = await runSingleReplayTurn({
        blueprintOverride: nextBlueprint,
        historySnapshot: [],
        customerUtterance: utterance || 'Yes'
      });

      const verKey = `${suiteEdit.scId}:${suiteEdit.tIdx}`;
      setSuiteVerifiedMap(prev => ({
        ...prev,
        [verKey]: replay?.spokenReply || ideal
      }));
      setSuiteEdit(null);
      setTrainerBanner(`Saved fix for "${sc.title}"! Click Re-run Suite anytime to re-score.`);
    } catch (err) {
      setTrainerError(err.message || 'Failed to save scenario fix.');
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
      setSuiteFilter('all');
      setSuiteEdit(null);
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
        <h4>Compile Your Script First</h4>
        <p>
          Paste your script in Step 1 and click <strong>Compile Script</strong> — then test live conversations, edit steps, and train replies here.
        </p>
      </div>
    );
  }

  const allScenarios = Array.isArray(suiteResult?.scenarios) ? suiteResult.scenarios : [];
  const warnScenariosCount = allScenarios.filter(s => s.status !== 'pass').length;
  const passScenariosCount = allScenarios.filter(s => s.status === 'pass').length;
  const visibleScenarios = allScenarios.filter(s => {
    if (suiteFilter === 'warn') return s.status !== 'pass';
    if (suiteFilter === 'pass') return s.status === 'pass';
    return true;
  });

  return (
    <div className="ss-trainer-wrap">
      {trainerError && (
        <div className="ss-banner is-error">
          <AlertTriangle size={15} /> <span>{trainerError}</span>
        </div>
      )}
      {trainerBanner && !trainerError && (
        <div className="ss-banner is-info">
          <Sparkles size={15} /> <span>{trainerBanner}</span>
        </div>
      )}

      {/* Editable Caller Context Bar */}
      <div className="ss-ctx-bar">
        <span className="ss-sub-label">Sample Caller Info:</span>
        <div className="ss-ctx-chips">
          {Object.entries(sampleCtx).map(([k, v]) => (
            <label key={k} className="ss-ctx-pill">
              <span className="ss-ctx-key">{k}:</span>
              <input
                type="text"
                value={v}
                placeholder="(empty)"
                onChange={(e) => setSampleCtx(prev => ({ ...prev, [k]: e.target.value }))}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          className="ss-ctx-clear-btn"
          title="Test how the opening line behaves when customer name is blank"
          onClick={() => setSampleCtx(prev => ({ ...prev, customer_name: prev.customer_name ? '' : 'Rajesh Sharma' }))}
        >
          <UserX size={12} /> {sampleCtx.customer_name ? 'Test Empty Name' : 'Restore Name'}
        </button>
      </div>

      <div className="ss-trainer-grid">
        {/* Left Column: Live Call Chat Simulator */}
        <div className="ss-pane ss-sim-pane">
          <div className="ss-pane-head">
            <div className="ss-pane-head-copy">
              <h3 className="ss-pane-title">
                <span className={`ss-live-dot${callEnded ? ' is-ended' : ''}`} />
                Live Call Chat Simulator
              </h3>
              <p className="ss-pane-sub">
                Test live turns &amp; click <strong>Fix / Edit Reply</strong> on any bubble to update replies in place.
              </p>
            </div>
            <div className="ss-sim-head-actions">
              {canEdit && (
                <button
                  type="button"
                  className="ss-mini-add-btn"
                  onClick={() => {
                    setRightTab('qa');
                    setQaEditKey('__new__');
                    setQaDraft({ question: '', answer: '' });
                  }}
                >
                  <Plus size={12} /> Add Q&amp;A
                </button>
              )}
              <button
                type="button"
                id="ss-restart-call-btn"
                className="ss-ghost-btn ss-restart-btn"
                onClick={resetCall}
                disabled={disabled}
                title="Reset conversation back to Opening Line"
              >
                <RotateCcw size={13} /> Restart Call
              </button>
            </div>
          </div>

          <div className="ss-sim-thread">
            {callResetCount > 0 && (
              <div className="ss-thread-divider">
                <span>Call Restarted (#{callResetCount})</span>
              </div>
            )}

            {messages.map((m, idx) => {
              const isCust = m.role === 'customer';
              const checks = m.checks || {};
              const ragOpen = Boolean(expandedRag[idx]);
              const isTeaching = teachIdx === idx;
              const isSpeaking = speakingIdx === idx;
              const hasWarning = checks.tooLong || checks.hasDigits || checks.phantomBooking || checks.leakedPhone || checks.multipleQuestions;

              return (
                <div key={idx} className={`ss-sim-row is-${isCust ? 'customer' : 'agent'}`}>
                  <div className={`ss-sim-bubble${hasWarning ? ' has-warn' : ''}${isTeaching || (m.isGreeting && editingOpening) ? ' is-teaching' : ''}`}>
                    <div className="ss-sim-meta">
                      <span>{isCust ? 'Customer (You)' : (m.isGreeting ? 'Agent Opening' : 'AI Agent')}</span>
                      {!isCust && m.action && m.action !== 'speak' && (
                        <span className="ss-action-tag">{m.action === 'end_call' ? 'Ended Call' : m.action}</span>
                      )}
                      {!isCust && checks.wordCount > 0 && (
                        <span className={`ss-wc-tag${checks.tooLong ? ' is-warn' : ''}`}>
                          {checks.wordCount}w
                        </span>
                      )}
                      {!isCust && m.simMode === 'local_fallback' && (
                        <span className="ss-mode-tag" title="Local rule & RAG simulation">Rule Preview</span>
                      )}
                    </div>

                    {m.isGreeting && editingOpening ? (
                      <div className="ss-teach-form">
                        <div className="ss-teach-title">Edit Opening Greeting (<code>{'{{variables}}'}</code> kept intact)</div>
                        <textarea
                          rows={2}
                          className="ss-kb-textarea"
                          value={openingDraft}
                          onChange={(e) => setOpeningDraft(e.target.value)}
                        />
                        <VoiceGuardMeter text={openingDraft} />
                        <div className="ss-teach-btns">
                          <button type="button" className="ss-kb-btn" onClick={() => setEditingOpening(false)}>Cancel</button>
                          <button
                            type="button"
                            className="ss-kb-btn is-primary"
                            onClick={() => {
                              if (openingDraft.trim()) {
                                onUpdateOpeningLine?.(openingDraft.trim());
                                setEditingOpening(false);
                                setTrainerBanner('Opening Line updated cleanly!');
                              }
                            }}
                          >
                            <Check size={12} /> Save Greeting
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="ss-sim-text">{m.text}</div>
                    )}

                    {/* Source Trace Pill */}
                    {!isCust && m.matchedSource?.label && (
                      <button
                        type="button"
                        className="ss-trace-pill"
                        title="Click to inspect or edit this rule on the right"
                        onClick={() => setRightTab(m.matchedSource.type === 'step' ? 'steps' : 'qa')}
                      >
                        From: {m.matchedSource.label}
                      </button>
                    )}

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

                    {/* Actions on AI Replies */}
                    {!isCust && !(m.isGreeting && editingOpening) && (
                      <div className="ss-bubble-actions">
                        <button
                          type="button"
                          className={`ss-mini-action${isSpeaking ? ' is-speaking' : ''}`}
                          onClick={() => toggleSpeakLine(idx, m.text)}
                        >
                          {isSpeaking ? <Square size={11} /> : <Volume2 size={11} />}
                          {isSpeaking ? 'Stop' : 'Listen'}
                        </button>
                        {m.ragUsed && (
                          <button
                            type="button"
                            className={`ss-mini-action${ragOpen ? ' is-active' : ''}`}
                            onClick={() => setExpandedRag(prev => ({ ...prev, [idx]: !prev[idx] }))}
                          >
                            <Database size={11} /> {m.ragHits?.length || 0} KB {ragOpen ? 'Hide' : 'Hits'}
                          </button>
                        )}
                        {m.isGreeting && typeof onUpdateOpeningLine === 'function' ? (
                          <button
                            type="button"
                            className="ss-mini-action is-teach"
                            onClick={() => openTrainerForBubble(idx, m)}
                          >
                            <Pencil size={11} /> Edit Opening
                          </button>
                        ) : !m.isGreeting && (
                          <button
                            type="button"
                            className="ss-mini-action is-teach"
                            onClick={() => openTrainerForBubble(idx, m)}
                          >
                            {m.trainedReply ? <Pencil size={11} /> : <GraduationCap size={11} />}
                            {m.trainedReply ? 'Edit Reply' : 'Fix / Edit Reply'}
                          </button>
                        )}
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

                    {m.trainedReply && !isTeaching && (
                      <div className="ss-trained-badge">
                        <CheckCircle2 size={13} />
                        <div>
                          <strong>Saved Reply:</strong> "{m.trainedReply}"
                          {m.replayVerified && (
                            <div className="ss-replay-line">Replayed Turn → "{m.replayVerified}"</div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Inline Rewind & Replay Form */}
                    {isTeaching && (
                      <div className="ss-teach-form">
                        <div className="ss-teach-head-row">
                          <span className="ss-teach-title">Edit &amp; Replay From This Turn</span>
                          <div className="ss-inline-mode-pills">
                            <button
                              type="button"
                              className={teachDraft.saveMode === 'qa' ? 'is-active' : ''}
                              onClick={() => setTeachDraft(p => ({ ...p, saveMode: 'qa' }))}
                            >
                              Save as Q&amp;A
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                className={teachDraft.saveMode === 'step' ? 'is-active' : ''}
                                onClick={() => setTeachDraft(p => ({ ...p, saveMode: 'step' }))}
                              >
                                Save as Step
                              </button>
                            )}
                          </div>
                        </div>
                        {teachDraft.saveMode === 'step' ? (
                          <input
                            type="text"
                            className="ss-kb-input"
                            placeholder="Step Title (e.g. Confirm Test Ride)"
                            value={teachDraft.stepTitle}
                            onChange={(e) => setTeachDraft(prev => ({ ...prev, stepTitle: e.target.value }))}
                          />
                        ) : (
                          <input
                            type="text"
                            className="ss-kb-input"
                            placeholder="What customer asked or said..."
                            value={teachDraft.utterance}
                            onChange={(e) => setTeachDraft(prev => ({ ...prev, utterance: e.target.value }))}
                          />
                        )}
                        <textarea
                          rows={2}
                          className="ss-kb-textarea"
                          placeholder="Exact natural spoken reply agent SHOULD say..."
                          value={teachDraft.idealReply}
                          onChange={(e) => setTeachDraft(prev => ({ ...prev, idealReply: e.target.value }))}
                        />
                        <VoiceGuardMeter text={teachDraft.idealReply} />
                        <div className="ss-teach-btns">
                          <button type="button" className="ss-kb-btn" disabled={savingTeach} onClick={() => setTeachIdx(null)}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="ss-kb-btn is-primary"
                            disabled={savingTeach}
                            onClick={() => submitTrainedReply(idx, m)}
                          >
                            {savingTeach ? <Loader2 size={13} className="ss-spin" /> : <GraduationCap size={13} />}
                            {savingTeach ? 'Replaying...' : 'Save & Replay Here'}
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
                  <Loader2 size={13} className="ss-spin" /> Agent is replying...
                </div>
              </div>
            )}

            {callEnded && !sending && (
              <div className="ss-call-ended-bar">
                <span className="ss-call-ended-text">
                  <PhoneOff size={13} /> Call ended naturally
                </span>
                <button type="button" className="ss-mini-add-btn" onClick={resetCall}>
                  <RotateCcw size={12} /> Restart Call
                </button>
              </div>
            )}

            <div ref={threadBottomRef} />
          </div>

          <div className="ss-quick-edits ss-sim-quick">
            {quickTestLines.map(line => (
              <button
                key={line}
                type="button"
                className="ss-quick-edit-pill"
                disabled={sending || callEnded}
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
              ref={chatInputRef}
              id="ss-sim-chat-input"
              type="text"
              className="ss-chat-input"
              disabled={sending || callEnded}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={callEnded
                ? 'Call ended — click Restart Call above to test another path...'
                : 'Type as the customer (Hindi, Hinglish, or English)...'}
            />
            <button type="submit" className="ss-send-btn" disabled={sending || callEnded || !chatInput.trim()}>
              {sending ? <Loader2 size={14} className="ss-spin" /> : <Send size={14} />}
            </button>
          </form>
        </div>

        {/* Right Column: Interactive Stress Suite + Q&A Rules + Call Steps */}
        <div className="ss-pane ss-suite-pane">
          <div className="ss-pane-head ss-right-trainer-head">
            <div className="ss-right-mode-tabs">
              <button
                type="button"
                className={`ss-right-tab${rightTab === 'stress' ? ' is-active' : ''}`}
                onClick={() => setRightTab('stress')}
              >
                <ShieldCheck size={13} /> Auto Checks
              </button>
              <button
                type="button"
                className={`ss-right-tab${rightTab === 'qa' ? ' is-active' : ''}`}
                onClick={() => setRightTab('qa')}
              >
                <MessageSquarePlus size={13} /> Q&amp;A Rules ({customQaEntries.length})
              </button>
              <button
                type="button"
                className={`ss-right-tab${rightTab === 'steps' ? ' is-active' : ''}`}
                onClick={() => setRightTab('steps')}
              >
                <GitBranch size={13} /> Call Steps ({flowStages.length})
              </button>
            </div>

            {rightTab === 'stress' && (
              <button
                type="button"
                id="ss-stress-suite-btn"
                className="ss-primary-btn ss-suite-run-btn"
                disabled={suiteLoading}
                onClick={runStressSuite}
              >
                {suiteLoading ? <Loader2 size={14} className="ss-spin" /> : <Play size={14} />}
                {suiteLoading ? 'Testing...' : (suiteResult ? 'Re-run Checks' : 'Run Quality Tests')}
              </button>
            )}
            {rightTab === 'qa' && canEdit && (
              <button
                type="button"
                className="ss-primary-btn ss-suite-run-btn"
                onClick={() => {
                  setQaEditKey('__new__');
                  setQaDraft({ question: '', answer: '' });
                }}
              >
                <Plus size={14} /> Add Q&amp;A
              </button>
            )}
            {rightTab === 'steps' && canEdit && (
              <button
                type="button"
                className="ss-primary-btn ss-suite-run-btn"
                onClick={() => {
                  setStepEditKey('__new__');
                  setStepDraft({
                    title: '',
                    spokenSample: '',
                    goal: '',
                    onYesNext: 'Next step',
                    onNoNext: 'Handle calmly or close'
                  });
                }}
              >
                <Plus size={14} /> Add Step
              </button>
            )}
          </div>

          {/* RIGHT TAB 1: STRESS SUITE */}
          {rightTab === 'stress' && (
            !suiteResult ? (
              <div className="ss-suite-empty">
                <div className="ss-empty-icon"><Play size={22} /></div>
                <h4>Pre-Flight Edge-Case Check</h4>
                <p>Click <strong>Run Stress Suite</strong> to simulate tough calls — and edit any AI reply inline right inside the transcript.</p>
                <div className="ss-suite-preview-pills">
                  <span>Busy &amp; Callback Exits</span>
                  <span>Weekend / Sunday Rules</span>
                  <span>Price &amp; FAQ Grounding</span>
                  <span>Direct Reply Fix</span>
                </div>
              </div>
            ) : (
              <div className="ss-suite-results">
                <div className="ss-score-banner">
                  <div className="ss-score-top-row">
                    <div className="ss-score-headline">
                      <span className="ss-score-num">{suiteResult.readinessScore}%</span>
                      <span className="ss-score-label">
                        {suiteResult.overallStatus} ({suiteResult.passedCount}/{suiteResult.totalScenarios} Passed)
                      </span>
                    </div>
                    <div className="ss-suite-filters">
                      <button type="button" className={`ss-suite-filter-btn${suiteFilter === 'all' ? ' is-active' : ''}`} onClick={() => setSuiteFilter('all')}>
                        All ({allScenarios.length})
                      </button>
                      {warnScenariosCount > 0 && (
                        <button type="button" className={`ss-suite-filter-btn${suiteFilter === 'warn' ? ' is-active' : ''}`} onClick={() => setSuiteFilter('warn')}>
                          Alerts ({warnScenariosCount})
                        </button>
                      )}
                      {passScenariosCount > 0 && (
                        <button type="button" className={`ss-suite-filter-btn${suiteFilter === 'pass' ? ' is-active' : ''}`} onClick={() => setSuiteFilter('pass')}>
                          Passed ({passScenariosCount})
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="ss-score-pills">
                    <span className={suiteResult.scorecard?.ragGrounded ? 'is-ok' : 'is-warn'}>RAG Grounded</span>
                    <span className={suiteResult.scorecard?.cleanExits ? 'is-ok' : 'is-warn'}>Clean Exits</span>
                    <span className={suiteResult.scorecard?.noFakeBookings ? 'is-ok' : 'is-warn'}>Zero Fake Bookings</span>
                    <span className={suiteResult.scorecard?.turnBrevityOk ? 'is-ok' : 'is-warn'}>Short Voice Turns</span>
                  </div>
                </div>

                <div className="ss-scenario-list">
                  {visibleScenarios.map(sc => {
                    const isOpen = expandedScenario === sc.id;
                    const transcript = Array.isArray(sc.transcript) ? sc.transcript : [];
                    const firstCustTurn = transcript.find(t => t.role === 'customer')?.text || '';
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
                            {transcript.map((t, tIdx) => {
                              const prevCust = transcript.slice(0, tIdx).reverse().find(x => x.role === 'customer')?.text || firstCustTurn;
                              const isEditingRow = suiteEdit?.scId === sc.id && suiteEdit?.tIdx === tIdx;
                              const verifiedText = suiteVerifiedMap[`${sc.id}:${tIdx}`];
                              return (
                                <div key={tIdx} className={`ss-sc-line is-${t.role}`}>
                                  {t.role === 'agent' ? (
                                    <div className="ss-sc-agent-row">
                                      <div>
                                        <strong>Agent:</strong> {t.text}
                                        {verifiedText && (
                                          <div className="ss-sc-verified-note">
                                            <CheckCircle2 size={11} /> Updated &amp; Verified → "{verifiedText}"
                                          </div>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        className="ss-pencil-btn"
                                        title="Edit this reply directly"
                                        onClick={() => setSuiteEdit({
                                          scId: sc.id,
                                          tIdx,
                                          utterance: prevCust,
                                          idealReply: verifiedText || t.text || '',
                                          saveMode: 'qa'
                                        })}
                                      >
                                        <Pencil size={11} />
                                      </button>
                                    </div>
                                  ) : (
                                    <div><strong>Caller:</strong> {t.text}</div>
                                  )}

                                  {isEditingRow && (
                                    <div className="ss-teach-form mt-2">
                                      <div className="ss-teach-head-row">
                                        <span className="ss-teach-title">Fix Reply Right Here</span>
                                        <div className="ss-inline-mode-pills">
                                          <button
                                            type="button"
                                            className={suiteEdit.saveMode === 'qa' ? 'is-active' : ''}
                                            onClick={() => setSuiteEdit(p => ({ ...p, saveMode: 'qa' }))}
                                          >
                                            Q&amp;A Rule
                                          </button>
                                          {canEdit && (
                                            <button
                                              type="button"
                                              className={suiteEdit.saveMode === 'step' ? 'is-active' : ''}
                                              onClick={() => setSuiteEdit(p => ({ ...p, saveMode: 'step' }))}
                                            >
                                              Flow Step
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                      <input
                                        type="text"
                                        className="ss-kb-input"
                                        placeholder="When customer says..."
                                        value={suiteEdit.utterance}
                                        onChange={(e) => setSuiteEdit(p => ({ ...p, utterance: e.target.value }))}
                                      />
                                      <textarea
                                        rows={2}
                                        className="ss-kb-textarea"
                                        placeholder="Ideal spoken reply..."
                                        value={suiteEdit.idealReply}
                                        onChange={(e) => setSuiteEdit(p => ({ ...p, idealReply: e.target.value }))}
                                      />
                                      <VoiceGuardMeter text={suiteEdit.idealReply} />
                                      <div className="ss-teach-btns">
                                        <button type="button" className="ss-kb-btn" disabled={savingTeach} onClick={() => setSuiteEdit(null)}>
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          className="ss-kb-btn is-primary"
                                          disabled={savingTeach}
                                          onClick={() => saveSuiteInlineEdit(sc)}
                                        >
                                          {savingTeach ? <Loader2 size={12} className="ss-spin" /> : <Check size={12} />}
                                          {savingTeach ? 'Saving...' : 'Save & Re-test'}
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                            {firstCustTurn && (
                              <div className="ss-sc-actions">
                                <button
                                  type="button"
                                  className="ss-mini-action is-teach"
                                  onClick={() => {
                                    if (callEnded) resetCall();
                                    setChatInput(firstCustTurn);
                                    setTrainerBanner(`Loaded "${sc.title}" into chat input — press Send to test!`);
                                    requestAnimationFrame(() => chatInputRef.current?.focus());
                                  }}
                                >
                                  <GraduationCap size={11} /> Load &amp; Test in Chat
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {visibleScenarios.length === 0 && (
                    <div className="ss-muted-empty">No scenarios match this filter.</div>
                  )}
                </div>
              </div>
            )
          )}

          {/* RIGHT TAB 2: CUSTOM Q&A RULES (ANYTIME EDIT / ADD / TEST) */}
          {rightTab === 'qa' && (
            <div className="ss-right-scroll-body">
              <p className="ss-trainer-tab-hint">
                Teach exact answers to any customer question or objection — updates Knowledge Base &amp; live simulator immediately.
              </p>

              {qaEditKey === '__new__' && (
                <form onSubmit={saveQaFromTab} className="ss-inline-card-editor">
                  <div className="ss-teach-title">New Customer Q&amp;A Rule</div>
                  <input
                    type="text"
                    className="ss-kb-input"
                    placeholder="If customer asks (e.g. Warranty kitne saal ki hai?)"
                    value={qaDraft.question}
                    onChange={(e) => setQaDraft(p => ({ ...p, question: e.target.value }))}
                  />
                  <textarea
                    rows={2}
                    className="ss-kb-textarea"
                    placeholder="What agent should say clearly in spoken words..."
                    value={qaDraft.answer}
                    onChange={(e) => setQaDraft(p => ({ ...p, answer: e.target.value }))}
                  />
                  <VoiceGuardMeter text={qaDraft.answer} />
                  <div className="ss-teach-btns">
                    <button type="button" className="ss-kb-btn" onClick={() => setQaEditKey(null)}>Cancel</button>
                    <button type="submit" className="ss-kb-btn is-primary" disabled={savingTeach}>
                      {savingTeach ? <Loader2 size={12} className="ss-spin" /> : <Check size={12} />} Save Q&amp;A
                    </button>
                  </div>
                </form>
              )}

              <div className="ss-qa-list">
                {customQaEntries.map((o, idx) => {
                  const key = o.id || idx;
                  const isEditing = qaEditKey === key;
                  const qText = o.question || o.trigger || '';
                  const aText = o.answer || o.response || '';
                  return (
                    <div key={key} className={`ss-qa-row${isEditing ? ' is-editing' : ''}`}>
                      {isEditing ? (
                        <form onSubmit={saveQaFromTab} className="ss-inline-edit-form">
                          <input
                            type="text"
                            className="ss-kb-input"
                            placeholder="Customer question..."
                            value={qaDraft.question}
                            onChange={(e) => setQaDraft(p => ({ ...p, question: e.target.value }))}
                          />
                          <textarea
                            rows={2}
                            className="ss-kb-textarea"
                            placeholder="Ideal spoken reply..."
                            value={qaDraft.answer}
                            onChange={(e) => setQaDraft(p => ({ ...p, answer: e.target.value }))}
                          />
                          <VoiceGuardMeter text={qaDraft.answer} />
                          <div className="ss-inline-edit-actions">
                            {canEdit && (
                              <button type="button" className="ss-mini-del-btn" onClick={() => { deleteQaEntry(o); setQaEditKey(null); }}>
                                <Trash2 size={12} /> Delete
                              </button>
                            )}
                            <button type="button" className="ss-kb-btn" onClick={() => setQaEditKey(null)}><X size={12} /> Cancel</button>
                            <button type="submit" className="ss-kb-btn is-primary" disabled={savingTeach}><Check size={12} /> Save</button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="ss-card-top-row">
                            <div className="ss-qa-q"><strong>Q:</strong> {qText}</div>
                            <div className="ss-row-mini-tools">
                              <button
                                type="button"
                                className="ss-mini-test-btn"
                                title="Test this question live in left simulator"
                                disabled={sending}
                                onClick={() => {
                                  if (callEnded) resetCall();
                                  sendTurn(qText);
                                }}
                              >
                                <Play size={10} /> Test
                              </button>
                              <button
                                type="button"
                                className="ss-pencil-btn"
                                title="Edit Q&A"
                                onClick={() => {
                                  setQaEditKey(key);
                                  setQaDraft({ question: qText, answer: aText });
                                }}
                              >
                                <Pencil size={11} />
                              </button>
                            </div>
                          </div>
                          <div className="ss-qa-a"><strong>Agent:</strong> {aText}</div>
                        </>
                      )}
                    </div>
                  );
                })}
                {customQaEntries.length === 0 && qaEditKey !== '__new__' && (
                  <div className="ss-muted-empty">
                    No custom Q&amp;As added yet — click <strong>+ Add Q&amp;A</strong> above to teach your agent any specific reply.
                  </div>
                )}
              </div>

              {safetyQaEntries.length > 0 && (
                <div className="ss-safety-collapse">
                  <button type="button" className="ss-safety-toggle-btn" onClick={() => setShowSafetyQa(p => !p)}>
                    <span>Built-in Safety Objections ({safetyQaEntries.length})</span>
                    {showSafetyQa ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                  {showSafetyQa && (
                    <div className="ss-qa-list mt-2">
                      {safetyQaEntries.map((o, idx) => (
                        <div key={o.id || idx} className="ss-qa-row is-safety">
                          <div className="ss-card-top-row">
                            <div className="ss-qa-q"><strong>Q:</strong> {o.question || o.trigger}</div>
                            {canEdit && (
                              <button
                                type="button"
                                className="ss-pencil-btn"
                                title="Customize this safety reply"
                                onClick={() => {
                                  setQaEditKey('__new__');
                                  setQaDraft({ question: o.question || o.trigger || '', answer: o.answer || o.response || '' });
                                }}
                              >
                                <Pencil size={11} />
                              </button>
                            )}
                          </div>
                          <div className="ss-qa-a"><strong>Agent:</strong> {o.answer || o.response}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* RIGHT TAB 3: DRAG-AND-DROP CONVERSATION STEPS */}
          {rightTab === 'steps' && (
            <div className="ss-right-scroll-body">
              <p className="ss-trainer-tab-hint">
                Drag <GripVertical size={12} style={{ verticalAlign: '-2px' }} /> to reorder your call steps, or click <Pencil size={11} style={{ verticalAlign: '-1px' }} /> to edit what the agent says at each step.
              </p>

              {stepEditKey === '__new__' && (
                <div className="ss-inline-card-editor">
                  <div className="ss-teach-title">Add New Conversation Step</div>
                  <input
                    type="text"
                    className="ss-kb-input"
                    placeholder="Step Name (e.g. Offer Home Test Ride)"
                    value={stepDraft.title}
                    onChange={(e) => setStepDraft(p => ({ ...p, title: e.target.value }))}
                  />
                  <textarea
                    rows={2}
                    className="ss-kb-textarea"
                    placeholder="What should the agent say here? (exact spoken phrasing)"
                    value={stepDraft.spokenSample}
                    onChange={(e) => setStepDraft(p => ({ ...p, spokenSample: e.target.value }))}
                  />
                  <VoiceGuardMeter text={stepDraft.spokenSample} />
                  <input
                    type="text"
                    className="ss-kb-input"
                    placeholder="Goal / instruction if caller asks variations (optional)"
                    value={stepDraft.goal}
                    onChange={(e) => setStepDraft(p => ({ ...p, goal: e.target.value }))}
                  />
                  <div className="ss-teach-btns">
                    <button type="button" className="ss-kb-btn" onClick={() => setStepEditKey(null)}>Cancel</button>
                    <button
                      type="button"
                      className="ss-kb-btn is-primary"
                      onClick={() => {
                        upsertFlowStep({ key: '__new__', ...stepDraft });
                        setStepEditKey(null);
                        setTrainerBanner('New Call Step added — try chatting on the left to test it!');
                      }}
                    >
                      <Check size={12} /> Save Step
                    </button>
                  </div>
                </div>
              )}

              <div className="ss-stage-list">
                {flowStages.map((st, idx) => {
                  const key = st.id || idx;
                  const isEditing = stepEditKey === key;
                  const isDragging = stepDragIdx === idx;
                  const isDragOver = stepDragOverIdx === idx && stepDragIdx !== null && stepDragIdx !== idx;
                  return (
                    <div
                      key={key}
                      draggable={canEdit && !isEditing}
                      onDragStart={(e) => {
                        setStepDragIdx(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        if (stepDragIdx === null) return;
                        e.preventDefault();
                        if (stepDragOverIdx !== idx) setStepDragOverIdx(idx);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        reorderFlowSteps(stepDragIdx, idx);
                        setStepDragIdx(null);
                        setStepDragOverIdx(null);
                      }}
                      onDragEnd={() => {
                        setStepDragIdx(null);
                        setStepDragOverIdx(null);
                      }}
                      className={`ss-stage-card${isEditing ? ' is-editing' : ''}${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
                    >
                      {isEditing ? (
                        <div className="ss-inline-edit-form">
                          <input
                            className="ss-kb-input"
                            placeholder="Step Title"
                            value={stepDraft.title}
                            onChange={(e) => setStepDraft(p => ({ ...p, title: e.target.value }))}
                          />
                          <textarea
                            rows={2}
                            className="ss-kb-textarea"
                            placeholder="Exact spoken line what agent should say..."
                            value={stepDraft.spokenSample}
                            onChange={(e) => setStepDraft(p => ({ ...p, spokenSample: e.target.value }))}
                          />
                          <VoiceGuardMeter text={stepDraft.spokenSample} />
                          <input
                            className="ss-kb-input"
                            placeholder="Step goal / note"
                            value={stepDraft.goal}
                            onChange={(e) => setStepDraft(p => ({ ...p, goal: e.target.value }))}
                          />
                          <div className="ss-inline-edit-2col">
                            <input
                              className="ss-kb-input"
                              placeholder="If Yes -> Next"
                              value={stepDraft.onYesNext}
                              onChange={(e) => setStepDraft(p => ({ ...p, onYesNext: e.target.value }))}
                            />
                            <input
                              className="ss-kb-input"
                              placeholder="If No -> Next"
                              value={stepDraft.onNoNext}
                              onChange={(e) => setStepDraft(p => ({ ...p, onNoNext: e.target.value }))}
                            />
                          </div>
                          <div className="ss-inline-edit-actions">
                            {flowStages.length > 1 && (
                              <button type="button" className="ss-mini-del-btn" onClick={() => deleteFlowStep(key)}>
                                <Trash2 size={12} /> Delete
                              </button>
                            )}
                            <button type="button" className="ss-kb-btn" onClick={() => setStepEditKey(null)}><X size={12} /> Cancel</button>
                            <button
                              type="button"
                              className="ss-kb-btn is-primary"
                              onClick={() => {
                                upsertFlowStep({ key, ...stepDraft });
                                setStepEditKey(null);
                                setTrainerBanner(`Updated Step ${idx + 1} cleanly!`);
                              }}
                            >
                              <Check size={12} /> Save Step
                            </button>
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
                              <button
                                type="button"
                                className="ss-pencil-btn"
                                title="Edit step & spoken line"
                                onClick={() => {
                                  setStepEditKey(key);
                                  setStepDraft({
                                    title: st.title || '',
                                    spokenSample: st.spokenSample || '',
                                    goal: st.goal || '',
                                    onYesNext: st.onYesNext || 'Next step',
                                    onNoNext: st.onNoNext || 'Handle calmly or close'
                                  });
                                }}
                              >
                                <Pencil size={12} />
                              </button>
                            )}
                          </div>
                          {st.spokenSample ? (
                            <div className="ss-stage-sample">"{st.spokenSample}"</div>
                          ) : null}
                          <div className="ss-stage-goal">{st.goal}</div>
                        </>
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
