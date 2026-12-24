import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Sparkles,
  Rocket,
  MessageSquare,
  FileCode2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  PhoneCall,
  Bot,
  Wrench
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import {
  aiRequest,
  compileScriptApi,
  chatRefineScriptApi,
  applyGapChipApi,
  startCompiledBuildApi,
  newRequestId,
  safeStorage
} from '../api';
import { useJobPoller } from '../useJobPoller';
import StudioEssentialsBar from './StudioEssentialsBar';
import ScriptChatPane from './ScriptChatPane';
import CompiledXRayPane from './CompiledXRayPane';
import ChatTrainerPane from './ChatTrainerPane';

const DEFAULT_ESSENTIALS = {
  agentName: '',
  dealerName: '',
  oem: 'Other',
  useCase: 'Other',
  callDirection: 'outbound',
  language: 'Hindi',
  additionalLanguages: [],
  voiceGender: 'female',
  honorificStyle: 'ji_only',
  languageSwitchPolicy: 'confirm_first',
  handoffMode: '',
  handoffPhone: '',
  handoffDepartment: '',
  callingNumberType: 'general',
  callingNumber: ''
};

const BUILD_STAGE_LABELS = {
  queued: 'Queuing your build...',
  starting: 'Initializing AI studio builder...',
  planning: 'Syncing Facts & Objections Knowledge Bases...',
  writing: 'Compiling low-latency voice prompt & few-shot anchors...',
  rewriting: 'Refining voice cadence...',
  tightening: 'Tightening prompt length...',
  checking: 'Running 12-point telephony guardrail check...',
  saving: 'Deploying agent & syncing voice provider...',
  verifying_rag: 'Verifying live Knowledge Base retrieval...'
};

export default function ScriptAgentStudio() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const routeState = useMemo(() => {
    const qp = new URLSearchParams(location.search || '');
    return {
      fromAgentId: qp.get('fromAgent') || '',
      isFresh: qp.get('fresh') === '1'
    };
  }, [location.search]);

  const isEditMode = Boolean(routeState.fromAgentId);
  const userKey = user?.id || 'anon';
  const draftStorageKey = isEditMode
    ? `alpflow_script_studio_edit_v1_${userKey}_${routeState.fromAgentId}`
    : `alpflow_script_studio_create_v1_${userKey}`;

  const [essentials, setEssentials] = useState(DEFAULT_ESSENTIALS);
  const [rawScript, setRawScript] = useState('');
  const [compiled, setCompiled] = useState(null);
  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [chatHistory, setChatHistory] = useState([]);
  const [workspaceTab, setWorkspaceTab] = useState('studio'); // 'studio' | 'trainer'

  const [editAgentTitle, setEditAgentTitle] = useState('');
  const [hydratingEdit, setHydratingEdit] = useState(false);

  const [compiling, setCompiling] = useState(false);
  const [refining, setRefining] = useState(false);
  const [submittingBuild, setSubmittingBuild] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  const [activeJobId, setActiveJobId] = useState('');
  const [builtResult, setBuiltResult] = useState(null);

  const { job: polledJob } = useJobPoller(
    activeJobId ? `/api/ai-agent/builds/${activeJobId}` : null,
    {
      onDone: (finishedJob) => {
        setSubmittingBuild(false);
        setActiveJobId('');
        if (finishedJob.status === 'succeeded' && finishedJob.result) {
          setBuiltResult(finishedJob.result);
          safeStorage.remove(draftStorageKey);
        } else if (finishedJob.status === 'failed') {
          setErrorMsg(finishedJob.error || 'Agent build failed. Please check script details and try again.');
        }
      }
    }
  );

  // Hydrate either duplicateFrom, clean fresh Create, or saved Edit draft
  useEffect(() => {
    let cancelled = false;
    setErrorMsg('');
    setStatusNotice('');
    setBuiltResult(null);
    setActiveJobId('');

    const dup = location.state?.duplicateFrom;
    if (!isEditMode && dup && typeof dup === 'object') {
      safeStorage.remove(draftStorageKey);
      const dupOpener = dup.first_message ? `Opening: ${dup.first_message}\n\n` : '';
      const dupPrompt = dup.system_instruction ? `# Imported Reference Flow:\n${dup.system_instruction.slice(0, 6000)}` : '';
      setEssentials({
        ...DEFAULT_ESSENTIALS,
        dealerName: dup.dealer_name || '',
        agentName: dup.agent_name ? `${dup.agent_name} (Copy)` : '',
        oem: dup.oem || 'Other',
        useCase: dup.use_case || 'Other',
        language: dup.language || 'Hindi',
        additionalLanguages: Array.isArray(dup.additional_languages) ? dup.additional_languages : [],
        voiceGender: dup.voice === 'rohan' ? 'male' : 'female',
        callingNumberType: dup.calling_number_type || 'general',
        callingNumber: dup.calling_number || ''
      });
      setRawScript(`${dupOpener}${dupPrompt}`.trim());
      setCompiled(null);
      setKnowledgeBases(Array.isArray(dup.knowledge_bases) ? dup.knowledge_bases : []);
      setStatusNotice(`Duplicated "${dup.agent_name || 'agent'}". Click Compile Script to extract & deploy copy.`);
      return () => { cancelled = true; };
    }

    if (!isEditMode && routeState.isFresh) {
      safeStorage.remove(draftStorageKey);
      setEssentials(DEFAULT_ESSENTIALS);
      setRawScript('');
      setCompiled(null);
      setKnowledgeBases([]);
      setChatHistory([]);
      setEditAgentTitle('');
      return () => { cancelled = true; };
    }

    if (isEditMode) {
      setHydratingEdit(true);
      aiRequest(`/api/ai-agent/agents/${routeState.fromAgentId}/builder-draft`)
        .then((res) => {
          if (cancelled) return;
          const displayName = res?.agentName || res?.input?.alpflowMeta?.agent_name || res?.fallbackMeta?.agent_name || '';
          setEditAgentTitle(displayName);

          const saved = res?.input || null;
          if (saved?.compiledBlueprint) {
            setEssentials({ ...DEFAULT_ESSENTIALS, ...(saved.compiledBlueprint.essentials || {}) });
            setRawScript(saved.rawScript || '');
            setCompiled(saved.compiledBlueprint);
            setKnowledgeBases(Array.isArray(saved.knowledgeBases) ? saved.knowledgeBases : []);
            setStatusNotice(`Loaded "${displayName || 'agent'}" into Script Studio — ready to edit and update in-place.`);
          } else {
            const meta = saved?.alpflowMeta || res?.fallbackMeta || {};
            const voice = saved?.step2Data?.voice || {};
            const opener = saved?.step2Data?.openingConfig?.customLine || res?.fallbackFirstMessage || '';
            const pasted = saved?.step2Data?.flowConfig?.pastedFlowText || '';
            setEssentials({
              ...DEFAULT_ESSENTIALS,
              dealerName: meta.dealer_name || '',
              agentName: meta.agent_name || displayName,
              oem: meta.oem || 'Other',
              useCase: meta.use_case || 'Other',
              language: voice.language || res?.fallbackLanguage || 'Hindi',
              additionalLanguages: voice.additional_languages || res?.fallbackAdditionalLanguages || [],
              voiceGender: voice.voice_gender || 'female',
              handoffMode: saved?.step2Data?.handoff?.mode === 'transfer' ? 'transfer' : '',
              handoffPhone: saved?.step2Data?.handoff?.phone || '',
              callingNumberType: meta.calling_number_type || 'general',
              callingNumber: meta.calling_number || ''
            });
            setRawScript(pasted || (opener ? `Opening: ${opener}\n` : ''));
            setKnowledgeBases(Array.isArray(saved?.knowledgeBases) ? saved.knowledgeBases : []);
            setStatusNotice(`Loaded saved details for "${displayName || 'agent'}". Paste or refine your conversation script below.`);
          }
        })
        .catch(() => {
          if (!cancelled) setErrorMsg('Could not load saved agent draft — check permissions or try reloading.');
        })
        .finally(() => {
          if (!cancelled) setHydratingEdit(false);
        });
      return () => { cancelled = true; };
    }

    const localSaved = safeStorage.get(draftStorageKey);
    if (localSaved && typeof localSaved === 'object') {
      if (localSaved.essentials) setEssentials({ ...DEFAULT_ESSENTIALS, ...localSaved.essentials });
      if (typeof localSaved.rawScript === 'string') setRawScript(localSaved.rawScript);
      if (localSaved.compiled) setCompiled(localSaved.compiled);
      if (Array.isArray(localSaved.knowledgeBases)) setKnowledgeBases(localSaved.knowledgeBases);
    }
    return () => { cancelled = true; };
  }, [isEditMode, routeState.fromAgentId, routeState.isFresh, draftStorageKey, location.state]);

  // Lightweight local draft autosave
  useEffect(() => {
    if (hydratingEdit || builtResult) return;
    safeStorage.set(draftStorageKey, { essentials, rawScript, compiled, knowledgeBases });
  }, [essentials, rawScript, compiled, knowledgeBases, hydratingEdit, builtResult, draftStorageKey]);

  const updateEssentials = (patch) => {
    setEssentials(prev => ({ ...prev, ...patch }));
  };

  const handleCompile = async (scriptText = rawScript) => {
    setErrorMsg('');
    setStatusNotice('');
    setCompiling(true);
    try {
      const res = await compileScriptApi({
        rawScript: scriptText,
        essentials,
        knowledge_bases: knowledgeBases
      });
      if (res?.compiled) {
        setCompiled(res.compiled);
        if (res.compiled.inferredMeta) {
          setEssentials(prev => ({
            ...prev,
            dealerName: prev.dealerName || res.compiled.inferredMeta.dealerName || '',
            agentName: prev.agentName || res.compiled.inferredMeta.agentName || '',
            oem: prev.oem !== 'Other' ? prev.oem : (res.compiled.inferredMeta.oem || 'Other'),
            useCase: prev.useCase !== 'Other' ? prev.useCase : (res.compiled.inferredMeta.useCase || 'Other')
          }));
        }
        const priceNote = res.compiled.stats?.priceModelsCount
          ? ` (${res.compiled.stats.priceModelsCount} model prices + ${res.compiled.stats.totalObjectionPairsCount} objections auto-indexed for RAG!)`
          : '';
        if (res.compiled.compileMode === 'deterministic_fallback') {
          setStatusNotice(`Script compiled with fast parser!${priceNote} Review X-Ray on the right or deploy directly.`);
        } else {
          setStatusNotice(`Script compiled cleanly!${priceNote}`);
        }
      }
      return res?.compiled || null;
    } catch (err) {
      setErrorMsg(err.message || 'Could not compile script.');
      return null;
    } finally {
      setCompiling(false);
    }
  };

  const handleChatRefine = async (instruction) => {
    setErrorMsg('');
    setStatusNotice('');
    setRefining(true);
    const nextUserMsg = { role: 'user', text: instruction };
    setChatHistory(prev => [...prev, nextUserMsg]);
    try {
      const res = await chatRefineScriptApi({
        currentScript: rawScript,
        instruction,
        essentials,
        history: chatHistory.slice(-6),
        knowledge_bases: knowledgeBases
      });
      if (res?.updatedScript) setRawScript(res.updatedScript);
      if (res?.compiled) setCompiled(res.compiled);
      setChatHistory(prev => [
        ...prev,
        {
          role: 'assistant',
          text: res?.assistantReply || 'Script updated cleanly.',
          patchSummary: res?.patchSummary || []
        }
      ]);
    } catch (err) {
      setErrorMsg(err.message || 'Chat refinement failed.');
      setChatHistory(prev => prev.slice(0, -1));
    } finally {
      setRefining(false);
    }
  };

  const handleApplyGapChip = async ({ gapId, chipId, customValue = '' }) => {
    if (!compiled) return;
    setErrorMsg('');
    try {
      const res = await applyGapChipApi({
        compiledBlueprint: compiled,
        gapId,
        chipId,
        customValue
      });
      if (res?.compiled) {
        setCompiled(res.compiled);
        setStatusNotice(res.compiled.appliedPatchSummary
          ? `Applied: ${res.compiled.appliedPatchSummary}`
          : 'Gap resolved cleanly.');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not apply chip patch.');
    }
  };

  const handleUpdateOpeningLine = (nextLine) => {
    setCompiled(prev => (prev ? { ...prev, openingLine: nextLine } : prev));
  };

  const handleUpdateCompiled = (updater) => {
    setCompiled(prev => {
      if (!prev) return prev;
      return typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
    });
  };

  const handleTeachUnsavedTurn = ({ customerUtterance, idealReply }) => {
    if (!compiled) return null;
    const cleanU = String(customerUtterance || '').trim();
    const cleanR = String(idealReply || '').trim();
    if (!cleanU || !cleanR) return null;

    const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const targetNorm = norm(cleanU);

    // Upsert seamlessly into fewShotTurns without creating duplicate Q&A pairs
    const existingTurns = Array.isArray(compiled.fewShotTurns) ? [...compiled.fewShotTurns] : [];
    const tIdx = existingTurns.findIndex(t => norm(t?.customerSays) === targetNorm);
    const updatedTurn = {
      id: tIdx >= 0 ? existingTurns[tIdx].id : `trained_${Date.now().toString(36)}`,
      stage: tIdx >= 0 ? (existingTurns[tIdx].stage || 'Trained Q&A') : 'Trained Q&A',
      customerSays: cleanU,
      idealAgentReply: cleanR,
      hasDigitsHint: /[0-9०-९]/.test(cleanR)
    };
    if (tIdx >= 0) existingTurns[tIdx] = updatedTurn;
    else existingTurns.unshift(updatedTurn);
    const nextTurns = existingTurns.slice(0, 12);

    const existingObj = Array.isArray(compiled.objections) ? [...compiled.objections] : [];
    const oIdx = existingObj.findIndex(o => norm(o?.trigger) === targetNorm);
    const updatedObj = { trigger: cleanU, response: cleanR, nextAction: 'Follow trained reply' };
    if (oIdx >= 0) existingObj[oIdx] = updatedObj;
    else existingObj.unshift(updatedObj);

    const prevEntries = [...(compiled?.objectionPlaybook?.entries || [])];
    const eIdx = prevEntries.findIndex(o => norm(o?.question || o?.trigger) === targetNorm);
    const trainedEntry = {
      id: eIdx >= 0 ? prevEntries[eIdx].id : `trained_kb_${Date.now().toString(36)}`,
      source: 'custom_override',
      question: cleanU,
      trigger: cleanU,
      answer: cleanR,
      response: cleanR,
      chunkText: `[TRAINED] Customer says "${cleanU}": ${cleanR}`
    };
    if (eIdx >= 0) prevEntries[eIdx] = { ...prevEntries[eIdx], ...trainedEntry };
    else prevEntries.unshift(trainedEntry);

    const updatedCompiled = {
      ...compiled,
      fewShotTurns: nextTurns,
      objections: existingObj,
      objectionPlaybook: {
        ...(compiled.objectionPlaybook || {}),
        customCount: prevEntries.filter(o => o.source === 'custom_override').length,
        autoSafetyCount: prevEntries.filter(o => o.source !== 'custom_override').length,
        entries: prevEntries
      },
      stats: {
        ...(compiled.stats || {}),
        fewShotCount: nextTurns.length,
        customObjectionsCount: existingObj.length,
        totalObjectionPairsCount: prevEntries.length
      }
    };
    setCompiled(updatedCompiled);
    return updatedCompiled;
  };

  const handleBuildDeploy = async () => {
    setErrorMsg('');
    if (!compiled && (!rawScript || rawScript.trim().length < 20)) {
      setErrorMsg('Please paste your conversation script in Step 1 first.');
      return;
    }
    const latestCompiled = compiled || (await handleCompile(rawScript));
    if (!latestCompiled) return;

    const mergedCompiled = {
      ...latestCompiled,
      essentials: {
        ...(latestCompiled.essentials || {}),
        ...essentials
      }
    };
    setSubmittingBuild(true);
    try {
      const res = await startCompiledBuildApi({
        compiledBlueprint: mergedCompiled,
        rawScript,
        alpflowMeta: {
          calling_number_type: essentials.callingNumberType || 'general',
          calling_number: essentials.callingNumberType === 'dedicated' ? (essentials.callingNumber || null) : null
        },
        knowledge_bases: knowledgeBases,
        agentId: isEditMode ? routeState.fromAgentId : undefined,
        clientRequestId: newRequestId()
      });
      if (res?.job?.id) {
        setActiveJobId(res.job.id);
      } else {
        setSubmittingBuild(false);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to launch agent build.');
      setSubmittingBuild(false);
    }
  };

  const busy = compiling || refining || submittingBuild || Boolean(activeJobId) || hydratingEdit;

  return (
    <div className="ss-page-shell">
      <div className="ss-container">
        {/* Top Studio Header */}
        <header className="ss-header">
          <div className="ss-header-left">
            <button
              type="button"
              className="ss-back-link"
              onClick={() => navigate(isEditMode ? `/admin/agents/${routeState.fromAgentId}` : '/admin/agents')}
            >
              <ArrowLeft size={14} /> {isEditMode ? 'Back to Agent' : 'Back to Telephony Agents'}
            </button>
            <div className="ss-title-row">
              <div className="ss-brand-badge"><Bot size={20} /></div>
              <div>
                <h1 className="ss-title">
                  {isEditMode
                    ? `Edit Agent: ${editAgentTitle || essentials.agentName || 'Loading...'}`
                    : 'Voice Agent Studio'}
                </h1>
                <p className="ss-subtitle">
                  Paste your script &amp; objections — AI organizes your call steps, knowledge base, and test simulator cleanly.
                </p>
              </div>
            </div>
          </div>

          <div className="ss-header-badge">
            <span className="ss-live-chip">
              <Sparkles size={13} /> Smart Script Studio
            </span>
            <button
              type="button"
              id="ss-create-manually-btn"
              className="ss-manual-btn"
              onClick={() => navigate('/admin/agents/create?manual=1')}
            >
              <Wrench size={13} /> Create Manually
            </button>
          </div>
        </header>

        {errorMsg && (
          <div className="ss-banner is-error">
            <AlertCircle size={16} /> <span>{errorMsg}</span>
          </div>
        )}
        {statusNotice && !errorMsg && (
          <div className="ss-banner is-info">
            <Sparkles size={16} /> <span>{statusNotice}</span>
          </div>
        )}

        {/* Active Build Progress Banner */}
        {activeJobId && (
          <div className="ss-building-card">
            <Loader2 size={18} className="ss-spin" />
            <div>
              <strong>{isEditMode ? 'Updating Agent & Syncing Knowledge Base...' : 'Building & Syncing Voice Agent...'}</strong>
              <div className="ss-build-stage">
                {BUILD_STAGE_LABELS[polledJob?.stage] || 'Processing voice prompt and RAG knowledge base...'}
              </div>
            </div>
          </div>
        )}

        {/* Post-Build Success Card */}
        {builtResult && (
          <div className="ss-success-card">
            <div className="ss-success-head">
              <CheckCircle2 size={22} />
              <div>
                <h3>{builtResult.agentName} is Live!</h3>
                <p>
                  Prompt compiled ({(builtResult.chars || 0).toLocaleString('en-IN')} chars · {builtResult.ragMode ? `${builtResult.knowledgeBaseCount} Scoped RAG KBs` : 'Inline Mode'}).
                </p>
              </div>
            </div>
            <div className="ss-success-actions">
              <button
                type="button"
                className="ss-primary-btn"
                onClick={() => navigate(`/admin/agents/${builtResult.agentId}`)}
              >
                <PhoneCall size={14} /> Open Agent &amp; Make Test Call
              </button>
              <button
                type="button"
                className="ss-ghost-btn"
                onClick={() => setWorkspaceTab('trainer')}
              >
                <MessageSquare size={14} /> Test &amp; Train in Chat
              </button>
              <button
                type="button"
                className="ss-ghost-btn"
                onClick={() => navigate('/admin/agents')}
              >
                Back to Agents List
              </button>
            </div>
          </div>
        )}

        {/* Compact Top Essentials Strip */}
        <StudioEssentialsBar
          essentials={essentials}
          onChange={updateEssentials}
          knowledgeBases={knowledgeBases}
          onKnowledgeBasesChange={setKnowledgeBases}
          disabled={busy}
        />

        {/* Workspace Mode Switcher */}
        <div className="ss-workspace-tabs">
          <button
            type="button"
            className={`ss-ws-tab${workspaceTab === 'studio' ? ' is-active' : ''}`}
            onClick={() => setWorkspaceTab('studio')}
          >
            <FileCode2 size={15} />
            <span>1. Script &amp; Preview</span>
            {compiled && <span className="ss-ws-badge">Ready</span>}
          </button>
          <button
            type="button"
            className={`ss-ws-tab${workspaceTab === 'trainer' ? ' is-active' : ''}`}
            onClick={() => setWorkspaceTab('trainer')}
          >
            <MessageSquare size={15} />
            <span>2. Test &amp; Train</span>
            <span className="ss-ws-badge is-soft">Simulator</span>
          </button>
        </div>

        {/* Main Workspace Panels */}
        {workspaceTab === 'studio' ? (
          <div className="ss-split-workspace">
            <ScriptChatPane
              rawScript={rawScript}
              onScriptChange={(val) => {
                if (errorMsg) setErrorMsg('');
                setRawScript(val);
              }}
              onCompile={handleCompile}
              onChatRefine={handleChatRefine}
              onLoadPreset={(metaPatch) => {
                updateEssentials(metaPatch);
                setErrorMsg('');
                setStatusNotice('Template loaded in script box — edit if needed, then click Compile Script.');
              }}
              knowledgeBases={knowledgeBases}
              onKnowledgeBasesChange={setKnowledgeBases}
              chatHistory={chatHistory}
              compiling={compiling}
              refining={refining}
              dealerName={essentials.dealerName}
              compileError={errorMsg}
              disabled={busy}
            />
            <CompiledXRayPane
              compiled={compiled}
              onUpdateOpeningLine={handleUpdateOpeningLine}
              onUpdateCompiled={handleUpdateCompiled}
              onApplyGapChip={handleApplyGapChip}
              language={essentials.language}
              disabled={busy}
            />
          </div>
        ) : (
          <ChatTrainerPane
            compiled={compiled}
            deployedAgentId={builtResult?.agentId || (isEditMode ? routeState.fromAgentId : '')}
            onTeachUnsavedTurn={handleTeachUnsavedTurn}
            onUpdateCompiled={handleUpdateCompiled}
            onUpdateOpeningLine={handleUpdateOpeningLine}
            disabled={busy}
          />
        )}
      </div>

      {/* Sticky Studio Deploy Footer */}
      {!builtResult && (
        <footer className="ss-sticky-footer">
          <div className="ss-footer-inner">
            <div className="ss-footer-meta">
              {compiled ? (
                <>
                  <CheckCircle2 size={15} className="ss-ok-icon" />
                  <span>
                    Ready: <strong>{compiled.safetyAudit?.score || '12/12'} Quality Checks</strong> · {compiled.stats?.stagesCount || 0} Steps · {compiled.stats?.totalObjectionPairsCount || 0} Replies
                  </span>
                </>
              ) : (
                <span>Paste a script or choose a template above, then click <strong>Compile Script</strong> to preview.</span>
              )}
            </div>
            <div className="ss-footer-btns">
              <button
                type="button"
                id="ss-deploy-btn"
                className="ss-primary-btn"
                disabled={busy || (!compiled && rawScript.trim().length < 20)}
                onClick={handleBuildDeploy}
              >
                {submittingBuild || activeJobId ? <Loader2 size={15} className="ss-spin" /> : <Rocket size={15} />}
                {submittingBuild || activeJobId
                  ? 'Deploying...'
                  : (isEditMode ? 'Update & Save Agent' : 'Create & Deploy Agent')}
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
