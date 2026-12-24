import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowLeft,
  ArrowRight,
  Sparkles,
  Check,
  AlertCircle,
  Gift,
  RotateCcw,
  Bot,
  Building2,
  Car,
  Globe,
  PhoneCall,
  Users,
  Layers,
  ShieldCheck,
  ListChecks,
  SlidersHorizontal,
  Wand2
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AGENT_OEMS, AGENT_USE_CASES } from '../../config/constants';
import { getDefaultSegmentForOem, getModelsFor } from '../../config/oemCatalog';
import {
  getDefaultVariablesForUseCase,
  getDefaultFlowForUseCase,
  getDefaultPersuasionConfig,
  resolvePersuasionUseCaseKey,
  getFeedbackPresets,
  getUseCaseBlueprint
} from '../../config/useCaseBlueprints';
import QuestionField from './QuestionField';
import BuilderSelect from './BuilderSelect';
import BuilderKnowledgePicker from './BuilderKnowledgePicker';
import ModelPricingSelector from './ModelPricingSelector';
import BranchHoursEditor from './BranchHoursEditor';
import VariablePicker from './VariablePicker';
import FlowBuilder from './FlowBuilder';
import FeedbackQuestionBuilder from './FeedbackQuestionBuilder';
import CustomQaDrawer from './CustomQaDrawer';
import Step3ReviewStudio from './Step3ReviewStudio';
import { useJobPoller } from './useJobPoller';
import { aiRequest, newRequestId, safeStorage } from './api';
import {
  answerProblems,
  inferSetupDefaults
} from '../../config/agentBuilderQuestions';

const STEPS = [
  { id: 'basics', label: 'Agent Setup' },
  { id: 'followups', label: 'Use-Case Details' },
  { id: 'review', label: 'Script & RAG Review' },
  { id: 'building', label: 'Building' }
];

const BUILD_STAGES = [
  { id: 'planning', label: 'Splitting Script vs Main Knowledge Base & planning deliverables' },
  { id: 'writing', label: 'Writing compact conversational voice script' },
  { id: 'checking', label: 'Checking spoken-form, no-price & RAG tool rules' },
  { id: 'saving', label: 'Syncing Knowledge Base & creating your agent' },
  { id: 'verifying_rag', label: 'Verifying live Knowledge Base retrieval' }
];

const stageIndex = (stage) => {
  if (!stage || stage === 'queued' || stage === 'starting') return -1;
  if (stage === 'rewriting' || stage === 'tightening') return 1;
  if (stage === 'needs_input') return 2;
  const i = BUILD_STAGES.findIndex(s => s.id === stage);
  return i === -1 ? 0 : i;
};

const USE_CASE_BADGES = {
  'Sales-Cold calling': 'Sales',
  'Sales-offer': 'Sales',
  'Sales-lead inquiry': 'Sales',
  'Sales-Feedback': 'Feedback',
  'Sales-Lost leads': 'Sales',
  'Free Service': 'Service',
  'Paid Service': 'Service',
  'Service-Offer': 'Service',
  'Service-Lost customer': 'Service',
  'Service-Feedback': 'Feedback',
  'Annual Maintenance': 'Retention',
  'Insurance Renewal': 'Retention',
  'Inbound Helpline / Reception': 'Inbound',
  'Other': 'Custom'
};

const USE_CASE_NEXT_HINTS = {
  'Sales-offer': 'Next: Choose 2W/3W/4W models, set prices or "None", add showroom addresses & open days, then enter active offer details & validity.',
  'Sales-Cold calling': 'Next: Select available OEM models, pricing mode, dealership hours, and qualification/pitch rules.',
  'Sales-lead inquiry': 'Next: Select available models, finance/waiting-period facts, showroom hours, and test-drive booking flow.',
  'Sales-Feedback': 'Next: Build multi-type feedback questions (Rating, Yes/No, Choice, Open) with optional hidden Answer/Reply Guides.',
  'Sales-Lost leads': 'Next: Select available models, share win-back hooks, and set callback/revisit handling.',
  'Free Service': 'Next: Select workshop locations, open days & hours, free vs chargeable items, and pickup/drop details.',
  'Paid Service': 'Next: Set optional service package prices or "None", workshop timings, inclusions, and pickup/drop rules.',
  'Service-Offer': 'Next: Enter workshop carnival/service discounts, labour vs parts scope, strict offer deadline, and open days.',
  'Service-Lost customer': 'Next: Add workshop branches & hours, win-back service offer, and authorized workshop benefits.',
  'Service-Feedback': 'Next: Customize multi-type service CSI questions with optional hidden Answer/Reply Guides & manager escalation.',
  'Annual Maintenance': 'Next: Enter AMC plan tiers, coverage/exclusions, workshop hours, and renewal steps.',
  'Insurance Renewal': 'Next: Enter partner insurers, add-on covers (Zero-Dep, RTI, Engine Protect), and quote callback rules.',
  'Inbound Helpline / Reception': 'Next: Pick supported inbound departments (sales, service, parts, complaints, breakdown), safety priority & KB FAQs.',
  'Other': 'Next: Define call direction, purpose, locations/timings, and custom RAG facts.'
};

const TARGET_BADGE = {
  script: { text: 'Short Script', cls: 'is-script' },
  kb: { text: 'Main KB (RAG)', cls: 'is-kb' },
  both: { text: 'Script + KB', cls: 'is-both' }
};

const USE_CASE_DISPLAY_LABELS = {
  'Service-Offer': 'Service Offer',
  'Sales-offer': 'Sales Offer',
  'Sales-Cold calling': 'Sales — Cold Calling',
  'Sales-lead inquiry': 'Sales — Lead Inquiry',
  'Sales-Feedback': 'Sales — Feedback (PSF)',
  'Sales-Lost leads': 'Sales — Lost Leads',
  'Service-Lost customer': 'Service — Lost Customer',
  'Service-Feedback': 'Service — Feedback (PSF)'
};

const USE_CASE_OPTIONS = AGENT_USE_CASES.map((u) => ({
  value: u,
  label: USE_CASE_DISPLAY_LABELS[u] || u,
  badge: USE_CASE_BADGES[u] || 'Custom'
}));

const OEM_OPTIONS = AGENT_OEMS.map((o) => ({
  value: o,
  label: o
}));

const DEFAULT_META = {
  oem: '',
  use_case: '',
  dealer_name: '',
  agent_name: '',
  user_id: '',
  calling_number_type: 'general',
  calling_number: ''
};

function createInitialStep2Data(meta = {}) {
  const blueprint = getUseCaseBlueprint(meta.use_case);
  const initialAnswers = {};
  if (blueprint.isFeedback) {
    initialAnswers.feedback_questions = getFeedbackPresets(meta.use_case);
  }
  return {
    segment: getDefaultSegmentForOem(meta.oem),
    selectedModels: [],
    priceMode: 'none',
    modelPrices: {},
    branches: [{ name: '', address: '', city: '', closedDaysOverride: '' }],
    hours: {
      openAllDays: false,
      openDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      openTime: '09:30 AM',
      closeTime: '06:30 PM',
      note: ''
    },
    voice: {
      language: 'Hindi',
      additional_languages: [],
      voice_gender: 'female',
      tone: 'warm',
      handoff: 'team_callback',
      handoff_phone: '',
      handoff_department: '',
      honorific_style: 'ji_only',
      schedule_depth: 'day_only',
      language_switch_policy: 'confirm_first'
    },
    useCaseAnswers: initialAnswers,
    customQas: [],
    flowMode: 'guided',
    pastedFlowText: '',
    variables: getDefaultVariablesForUseCase(meta.use_case),
    flowSteps: getDefaultFlowForUseCase(meta.use_case),
    branchRules: [],
    persuasionConfig: getDefaultPersuasionConfig(meta.use_case),
    openingConfig: { mode: 'auto_recommended', personaName: '', customLine: '' },
    dataColumns: [
      'Customer Name',
      'Mobile Number',
      ...getDefaultVariablesForUseCase(meta.use_case).map((v) => v.label)
    ]
  };
}

export default function AgentBuildWizard() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const urlParams = new URLSearchParams(location.search || '');
  const routeFromAgentId = urlParams.get('fromAgent');
  const isFreshCreate = urlParams.get('fresh') === '1';
  const createDraftKey = `alpflow_ai_build_create_v3_${user?.id || 'anon'}`;
  const draftKey = routeFromAgentId
    ? `alpflow_ai_build_edit_v3_${user?.id || 'anon'}_${routeFromAgentId}`
    : createDraftKey;

  const [step, setStep] = useState('basics');
  const [stage2Tab, setStage2Tab] = useState('models'); // 'models' | 'playbook' | 'flow' | 'fields'
  const [editingAgentId, setEditingAgentId] = useState(routeFromAgentId || null);
  const [editingAgentName, setEditingAgentName] = useState('');
  const [simpleMode, setSimpleMode] = useState(true);
  const [alpflowMeta, setAlpflowMeta] = useState(DEFAULT_META);
  const [step2Data, setStep2Data] = useState(() => createInitialStep2Data(DEFAULT_META));
  const [step2ContextKey, setStep2ContextKey] = useState('');
  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [step3Overrides, setStep3Overrides] = useState(null);
  const [splitPreview, setSplitPreview] = useState(null);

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
    // Purge legacy shared v2 draft so old Edit state can never leak into Create Agent
    safeStorage.remove(`alpflow_ai_build_draft_v2_${user?.id || 'anon'}`);
    safeStorage.remove('alpflow_ai_build_draft_v2_anon');
    // Always load AI config regardless of create/edit mode
    aiRequest('/api/ai-agent/config')
      .then(c => {
        setConfig(c);
        if (c?.activeBuildSession) setSessionActive(true);
      })
      .catch(() => setConfig({ enabled: true, builds: null }));

    if (routeFromAgentId) {
      setEditingAgentId(routeFromAgentId);
      setMessage(null);
      aiRequest(`/api/ai-agent/agents/${encodeURIComponent(routeFromAgentId)}/builder-draft`)
        .then((res) => {
          if (res?.found && res.input?.alpflowMeta) {
            const loadedMeta = { ...DEFAULT_META, ...res.input.alpflowMeta };
            const resolvedName = res.agentName || loadedMeta.agent_name || loadedMeta.dealer_name || 'Agent';
            setEditingAgentName(resolvedName);
            setAlpflowMeta(loadedMeta);
            const defaults = createInitialStep2Data(loadedMeta);
            if (res.input.step2Data && typeof res.input.step2Data === 'object') {
              setStep2Data({
                ...defaults,
                ...res.input.step2Data,
                voice: { ...defaults.voice, ...(res.input.step2Data.voice || {}) }
              });
            } else {
              setStep2Data(defaults);
            }
            if (res.input.step3Overrides) setStep3Overrides(res.input.step3Overrides);
            if (Array.isArray(res.input.knowledge_bases)) setKnowledgeBases(res.input.knowledge_bases);
            setStep('followups');
            setStage2Tab('models');
            setMessage({
              kind: 'info',
              text: `Editing "${resolvedName}". All previously saved details are loaded — updates will save directly to this agent.`
            });
          } else if (res?.fallbackMeta) {
            const loadedMeta = { ...DEFAULT_META, ...res.fallbackMeta };
            const resolvedName = res.agentName || loadedMeta.agent_name || loadedMeta.dealer_name || 'Agent';
            setEditingAgentName(resolvedName);
            setAlpflowMeta(loadedMeta);
            const defaults = createInitialStep2Data(loadedMeta);
            if (res.fallbackFirstMessage) {
              defaults.openingConfig = {
                ...(defaults.openingConfig || {}),
                mode: 'custom_opener',
                customLine: res.fallbackFirstMessage
              };
            }
            if (res.fallbackLanguage) {
              defaults.voice = {
                ...defaults.voice,
                language: res.fallbackLanguage,
                additional_languages: Array.isArray(res.fallbackAdditionalLanguages) ? res.fallbackAdditionalLanguages : []
              };
            }
            setStep2Data(defaults);
            setStep(loadedMeta.oem && loadedMeta.use_case && loadedMeta.dealer_name ? 'followups' : 'basics');
            setStage2Tab('models');
            setMessage({
              kind: 'info',
              text: `Editing "${resolvedName}". Loaded existing setup details — complete or tweak any section to update this agent.`
            });
          }
        })
        .catch(() => {});
      return;
    }

    // Create New Agent Mode: strictly never inherit any Edit draft
    setEditingAgentId(null);
    setEditingAgentName('');

    if (isFreshCreate) {
      safeStorage.remove(createDraftKey);
      setAlpflowMeta(DEFAULT_META);
      setStep2Data(createInitialStep2Data(DEFAULT_META));
      setStep2ContextKey('');
      setKnowledgeBases([]);
      setStep3Overrides(null);
      setSplitPreview(null);
      setStep('basics');
      setStage2Tab('models');
      setErrors({});
      setMetaErrors({});
      setMessage(null);
      return;
    }

    const draft = safeStorage.get(createDraftKey);
    if (draft?.alpflowMeta && !draft.editingAgentId) {
      setAlpflowMeta({ ...DEFAULT_META, ...draft.alpflowMeta });
      if (draft.step2Data) {
        const expectedTag = resolvePersuasionUseCaseKey(draft.alpflowMeta.use_case);
        const savedPersuasion = draft.step2Data.persuasionConfig;
        const stalePersuasion =
          !savedPersuasion ||
          !savedPersuasion.useCaseTag ||
          savedPersuasion.useCaseTag !== expectedTag;
        const initialDefaults = createInitialStep2Data(draft.alpflowMeta);
        setStep2Data({
          ...initialDefaults,
          ...draft.step2Data,
          voice: {
            ...initialDefaults.voice,
            ...(draft.step2Data.voice || {})
          },
          persuasionConfig: stalePersuasion
            ? getDefaultPersuasionConfig(draft.alpflowMeta.use_case)
            : savedPersuasion
        });
      }
      setStep2ContextKey(draft.step2ContextKey || '');
      setKnowledgeBases(Array.isArray(draft.knowledgeBases) ? draft.knowledgeBases : []);
      if (draft.step3Overrides) setStep3Overrides(draft.step3Overrides);
      if (draft.splitPreview) setSplitPreview(draft.splitPreview);
      if (draft.step && draft.step !== 'building') setStep(draft.step);
    }

    const jobParam = urlParams.get('job');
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
  }, [draftKey, routeFromAgentId, isFreshCreate]);

  useEffect(() => {
    if (step === 'building') return;
    // Strict guard: never write an Edit session into the Create draft key
    if (!routeFromAgentId && editingAgentId) return;
    safeStorage.set(draftKey, {
      editingAgentId: routeFromAgentId || null,
      alpflowMeta,
      step2Data,
      step2ContextKey,
      knowledgeBases,
      step3Overrides,
      splitPreview,
      step
    });
  }, [draftKey, routeFromAgentId, editingAgentId, alpflowMeta, step2Data, step2ContextKey, knowledgeBases, step3Overrides, splitPreview, step]);

  const skipToManual = () => navigate('/admin/agents/create?manual=1');

  const blueprint = useMemo(
    () => getUseCaseBlueprint(alpflowMeta.use_case),
    [alpflowMeta.use_case]
  );

  const currentContextKey = `${alpflowMeta.oem}::${alpflowMeta.use_case}`;

  const autoAgentName = useMemo(() => {
    const dealer = alpflowMeta.dealer_name.trim();
    const useCase = alpflowMeta.use_case.trim();
    if (dealer && useCase) return `${dealer} — ${useCase}`;
    if (dealer) return dealer;
    if (alpflowMeta.oem && useCase) return `${alpflowMeta.oem} — ${useCase}`;
    return 'New AI Voice Agent';
  }, [alpflowMeta.dealer_name, alpflowMeta.use_case, alpflowMeta.oem]);

  const displayAgentName = alpflowMeta.agent_name.trim() || autoAgentName;

  const dealershipOptions = useMemo(() => ([
    { value: '', label: 'Unassigned (Global)', sublabel: 'Available across all dealerships' },
    ...users.map((u) => ({
      value: u.id,
      label: u.name ? u.name : u.email,
      sublabel: u.name ? u.email : undefined
    }))
  ]), [users]);

  const callingNumberOptions = useMemo(() => (
    callingNumbers.map((c) => ({
      value: c.number,
      label: c.number,
      sublabel: c.label || undefined
    }))
  ), [callingNumbers]);

  const updateMetaField = (field, val) => {
    setAlpflowMeta((prev) => ({ ...prev, [field]: val }));
    if (metaErrors[field]) setMetaErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const patchStep2 = (patch) => {
    setStep2Data((prev) => ({ ...prev, ...patch }));
  };

  const updateUseCaseAnswer = (qId, val) => {
    setStep2Data((prev) => ({
      ...prev,
      useCaseAnswers: {
        ...(prev.useCaseAnswers || {}),
        [qId]: val
      }
    }));
    if (errors[qId]) setErrors((prev) => ({ ...prev, [qId]: '' }));
  };

  const validateBasics = () => {
    const mErrs = {};
    if (!alpflowMeta.oem || !alpflowMeta.oem.trim()) mErrs.oem = 'Please select an OEM.';
    if (!alpflowMeta.use_case || !alpflowMeta.use_case.trim()) mErrs.use_case = 'Please select a Use Case.';
    if (!alpflowMeta.dealer_name || !alpflowMeta.dealer_name.trim()) mErrs.dealer_name = 'Please enter the Dealer Name.';
    if (alpflowMeta.calling_number_type === 'dedicated' && !String(alpflowMeta.calling_number || '').trim()) {
      mErrs.calling_number = 'Please select or enter a Dedicated Calling Number.';
    }
    setMetaErrors(mErrs);

    if (Object.keys(mErrs).length) {
      document.getElementById('alpflow-setup-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    return true;
  };

  const goStep2 = () => {
    if (!validateBasics()) return;
    setMessage(null);
    if (step2ContextKey !== currentContextKey) {
      const fresh = createInitialStep2Data(alpflowMeta);
      // Preserve branches/hours/voice if user already entered them and only tweaked OEM/Use Case
      setStep2Data((prev) => ({
        ...fresh,
        branches: prev.branches?.length ? prev.branches : fresh.branches,
        hours: prev.hours || fresh.hours,
        voice: prev.voice || fresh.voice,
        customQas: prev.customQas || []
      }));
      setStep2ContextKey(currentContextKey);
      setStage2Tab('models');
      setStep3Overrides(null);
      setErrors({});
    }
    setStep('followups');
    window.scrollTo(0, 0);
  };

  const validateStep2 = () => {
    const standardQuestions = (blueprint.questions || []).filter((q) => q.type !== 'feedback_builder');
    const errs = answerProblems(standardQuestions, step2Data.useCaseAnswers || {});

    const fbQuestion = (blueprint.questions || []).find((q) => q.type === 'feedback_builder');
    if (fbQuestion) {
      const fbList = Array.isArray(step2Data.useCaseAnswers?.[fbQuestion.id])
        ? step2Data.useCaseAnswers[fbQuestion.id]
        : [];
      const validFb = fbList.filter((item) => String(item?.question || '').trim());
      if (validFb.length === 0) {
        errs[fbQuestion.id] = 'Please include at least one feedback question.';
      }
    }

    if (step2Data.voice?.handoff === 'transfer') {
      const phone = String(step2Data.voice.handoff_phone || '').trim();
      if (!/^\+?[1-9]\d{7,14}$/.test(phone.replace(/[\s-]/g, ''))) {
        errs.handoff_phone = 'Enter transfer number with country code, e.g. +919876543210.';
      }
    }

    setErrors(errs);
    if (step2Data.flowMode === 'pasted' && String(step2Data.pastedFlowText || '').trim().length >= 20) {
      setErrors({});
      setMessage(null);
      return true;
    }
    if (Object.keys(errs).length) {
      const firstKey = Object.keys(errs)[0];
      const targetTab = firstKey === 'handoff_phone' ? 'models' : 'playbook';
      setStage2Tab(targetTab);
      setMessage({
        kind: 'error',
        text: `Please complete the highlighted required field${Object.keys(errs).length > 1 ? 's' : ''} in "${targetTab === 'models' ? 'Showroom & Models' : `${alpflowMeta.use_case} Details`}".`
      });
      setTimeout(() => {
        const el = document.getElementById(`q-${firstKey}`) || document.getElementById('aib-step2-playbook');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
      return false;
    }
    setMessage(null);
    return true;
  };

  const fillSampleDealershipData = () => {
    const seg = step2Data.segment || getDefaultSegmentForOem(alpflowMeta.oem);
    const catalogModels = getModelsFor(alpflowMeta.oem, seg);
    const sampleModels = step2Data.selectedModels?.length ? step2Data.selectedModels : catalogModels.slice(0, 2);
    const nextAnswers = { ...(step2Data.useCaseAnswers || {}) };
    for (const q of blueprint.questions || []) {
      const cur = nextAnswers[q.id];
      const isEmpty = cur === undefined || cur === null || cur === '' || (Array.isArray(cur) && cur.length === 0);
      if (!isEmpty) continue;
      if (q.type === 'multi' && Array.isArray(q.options) && q.options.length) {
        nextAnswers[q.id] = [q.options[0].value];
      } else if (q.type === 'radio' && Array.isArray(q.options) && q.options.length) {
        nextAnswers[q.id] = q.options[0].value;
      } else if (q.type === 'feedback_builder') {
        nextAnswers[q.id] = getFeedbackPresets(alpflowMeta.use_case);
      } else if (q.placeholder) {
        nextAnswers[q.id] = String(q.placeholder).replace(/^e\.g\.\s*/i, '').trim();
      }
    }
    const existingBranches = Array.isArray(step2Data.branches) ? step2Data.branches : [];
    const filledBranches = existingBranches.some(b => b.name || b.address || b.city)
      ? existingBranches
      : [{ name: `${alpflowMeta.dealer_name || 'Main'} Showroom`, address: 'Station Road, Near Main Chowk', city: 'Pune', closedDaysOverride: '' }];
    patchStep2({
      segment: seg,
      selectedModels: sampleModels,
      branches: filledBranches,
      useCaseAnswers: nextAnswers,
      openingConfig: {
        ...(step2Data.openingConfig || {}),
        personaName: step2Data.openingConfig?.personaName || (step2Data.voice?.voice_gender === 'male' ? 'Rohan' : 'Ananya')
      }
    });
    setErrors({});
    setMessage({ kind: 'info', text: `Loaded ready-to-edit ${alpflowMeta.oem} (${alpflowMeta.use_case}) sample data. Review & customize as needed!` });
  };

  const refreshSplitPreview = async (nextOverrides = step3Overrides) => {
    const preview = await aiRequest('/api/ai-agent/split-preview', {
      method: 'POST',
      body: { alpflowMeta, step2Data, step3Overrides: nextOverrides }
    });
    setSplitPreview(preview);
    return preview;
  };

  const handleOverridesChange = (nextOverrides) => {
    setStep3Overrides(nextOverrides);
    refreshSplitPreview(nextOverrides).catch(() => {});
  };

  const goReview = async () => {
    if (!validateStep2()) return;
    setMessage(null);
    setBusy(true);
    try {
      await refreshSplitPreview(step3Overrides);
      setStep('review');
      window.scrollTo(0, 0);
    } catch (err) {
      setMessage({ kind: 'error', text: err.message || 'Could not generate Script vs Knowledge Base preview.' });
    } finally {
      setBusy(false);
    }
  };

  const startBuild = async () => {
    setBusy(true);
    setMessage(null);
    setFailedJob(null);
    const inferredAnswers = inferSetupDefaults(alpflowMeta, {
      ...(step2Data.voice || {}),
      ...(step2Data.useCaseAnswers?.custom_direction ? { call_direction: step2Data.useCaseAnswers.custom_direction } : {})
    });
    const kbPayload = knowledgeBases.map(({ knowledge_base_id, enabled, priority, usage_hint }) => ({ knowledge_base_id, enabled, priority, usage_hint }));
    try {
      const data = await aiRequest('/api/ai-agent/builds', {
        method: 'POST',
        body: {
          answers: inferredAnswers,
          followUps: [],
          knowledge_bases: kbPayload,
          alpflowMeta,
          step2Data,
          step3Overrides,
          ...(routeFromAgentId ? { agentId: routeFromAgentId } : {}),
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
    : builds.unlimited ? 'Unlimited builds on SuperAdmin'
    : `${builds.remaining} of ${builds.limit} free build${builds.limit === 1 ? '' : 's'} left today`;

  const activeStep = step === 'building' ? 'building' : step;
  const stepPos = STEPS.findIndex(s => s.id === activeStep);

  const selectedUserLabel = useMemo(() => {
    if (!alpflowMeta.user_id) return 'Unassigned (Global)';
    const match = users.find(u => u.id === alpflowMeta.user_id);
    if (!match) return alpflowMeta.user_id;
    return match.name ? `${match.name} (${match.email})` : match.email;
  }, [alpflowMeta.user_id, users]);

  const callerIdSummary = alpflowMeta.calling_number_type === 'dedicated'
    ? `Dedicated (${alpflowMeta.calling_number || 'Number pending'})`
    : 'General / Default Caller ID';

  const dealerPlaceholder = alpflowMeta.oem && alpflowMeta.oem !== 'Other'
    ? `e.g. Your ${alpflowMeta.oem} Dealership`
    : 'e.g. Your Dealership Name';

  const nextStepHint = USE_CASE_NEXT_HINTS[alpflowMeta.use_case]
    || 'Select an OEM, Use Case, and Dealer Name to tailor the next questions for your voice agent.';

  return (
    <div className="aib-page-shell">
      <div className="aib-container">
        {/* Top Hero Header */}
        <header className="aib-hero-header">
          <div className="aib-hero-left">
            <button
              type="button"
              onClick={() => navigate('/admin/agents')}
              className="aib-back-link"
            >
              <ArrowLeft size={15} /> Back to Telephony Agents
            </button>
            <div className="aib-hero-title-row">
              <div className="aib-hero-icon">
                <Bot size={22} />
              </div>
              <div>
                <div className="aib-hero-title-line">
                  <h1 className="aib-hero-title">
                    {editingAgentId ? `Edit Agent: ${editingAgentName || displayAgentName}` : 'Build Voice Agent'}
                  </h1>
                  <span className="aib-ai-pill">
                    <Sparkles size={11} /> {editingAgentId ? 'Editing Saved Agent' : 'AI Studio'}
                  </span>
                </div>
                <p className="aib-hero-subtitle">
                  {editingAgentId
                    ? `Editing "${editingAgentName || displayAgentName}" — changes will update this exact agent in place.`
                    : 'Short, natural voice scripts powered by structured RAG Knowledge Bases.'}
                </p>
              </div>
            </div>
          </div>

          {step !== 'building' && (
            <div className="aib-hero-actions d-flex align-items-center gap-2">
              <button
                type="button"
                className="aib-ghost-btn"
                onClick={() => navigate(`/admin/agents/create${editingAgentId ? `?fromAgent=${editingAgentId}` : '?fresh=1'}`)}
              >
                <Sparkles size={13} /> Script-First Studio
              </button>
              <button
                type="button"
                className="aib-ghost-btn"
                onClick={skipToManual}
              >
                Manual Setup
              </button>
            </div>
          )}
        </header>

        {/* Stepper */}
        <div className="aib-stepper-card">
          <ol className="stepper mb-0" aria-label="Build progress">
            {STEPS.map((s, i) => (
              <li key={s.id} style={{ display: 'contents' }}>
                <span className={`stepper-step${i === stepPos ? ' is-active' : i < stepPos ? ' is-done' : ''}`} aria-current={i === stepPos ? 'step' : undefined}>
                  <span className="stepper-dot">{i < stepPos ? <Check size={12} aria-hidden="true" /> : i + 1}</span>
                  {s.label}
                </span>
                {i < STEPS.length - 1 && <span className="stepper-line" aria-hidden="true" />}
              </li>
            ))}
          </ol>
        </div>

        {config && config.enabled === false && (
          <div className="alert alert-warning d-flex align-items-center gap-2 mb-3" style={{ borderRadius: '14px' }}>
            <AlertCircle size={18} />
            <div>
              AI building is turned off right now in Admin Settings. You can still{' '}
              <button type="button" className="btn btn-link p-0 align-baseline fw-semibold" onClick={skipToManual}>set up the agent manually</button>.
            </div>
          </div>
        )}

        {message && (
          <div className={`alert alert-${message.kind === 'error' ? 'danger' : message.kind === 'warn' ? 'warning' : 'info'} d-flex align-items-center gap-2 mb-3`} style={{ borderRadius: '14px' }}>
            {message.kind === 'info' ? <Sparkles size={18} /> : <AlertCircle size={18} />}
            <div>{message.text}</div>
          </div>
        )}

        {/* ── STEP 1: PAGE 1 SETUP ── */}
        {step === 'basics' && (
          <div className="aib-page1-grid">
            <section id="alpflow-setup-card" className="aib-setup-card">
              <div className="aib-card-section">
                <div className="aib-section-head">
                  <div className="aib-section-badge">
                    <Layers size={15} />
                  </div>
                  <div>
                    <h2 className="aib-section-title">Brand, Use Case &amp; Dealership Identity</h2>
                    <p className="aib-section-desc">
                      Choose the OEM and Use Case, then enter the Dealer Name your voice agent represents.
                    </p>
                  </div>
                </div>

                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="aib-field-label" htmlFor="setup-oem">
                      OEM (Manufacturer) <span className="aib-q-req">*</span>
                    </label>
                    <BuilderSelect
                      id="setup-oem"
                      options={OEM_OPTIONS}
                      value={alpflowMeta.oem}
                      onChange={(val) => updateMetaField('oem', val)}
                      placeholder="Select OEM..."
                      searchPlaceholder="Search manufacturer..."
                      icon={<Car size={16} />}
                      error={Boolean(metaErrors.oem)}
                      disabled={busy}
                    />
                    {metaErrors.oem && <div className="aib-q-error">{metaErrors.oem}</div>}
                  </div>

                  <div className="col-md-6">
                    <label className="aib-field-label" htmlFor="setup-use-case">
                      Use Case <span className="aib-q-req">*</span>
                    </label>
                    <BuilderSelect
                      id="setup-use-case"
                      options={USE_CASE_OPTIONS}
                      value={alpflowMeta.use_case}
                      onChange={(val) => updateMetaField('use_case', val)}
                      placeholder="Select Use Case..."
                      searchPlaceholder="Search use case..."
                      icon={<Sparkles size={16} />}
                      error={Boolean(metaErrors.use_case)}
                      disabled={busy}
                    />
                    {metaErrors.use_case && <div className="aib-q-error">{metaErrors.use_case}</div>}
                  </div>

                  <div className="col-md-6">
                    <label className="aib-field-label" htmlFor="setup-dealer-name">
                      Dealer Name <span className="aib-q-req">*</span>
                    </label>
                    <div className={`aib-input-wrap${metaErrors.dealer_name ? ' is-error' : ''}`}>
                      <Building2 size={16} className="aib-input-icon" />
                      <input
                        id="setup-dealer-name"
                        type="text"
                        className="aib-input"
                        value={alpflowMeta.dealer_name}
                        onChange={(e) => updateMetaField('dealer_name', e.target.value)}
                        placeholder={dealerPlaceholder}
                        maxLength={120}
                        disabled={busy}
                      />
                    </div>
                    <p className="aib-field-hint">Spoken by the agent when introducing who is calling.</p>
                    {metaErrors.dealer_name && <div className="aib-q-error">{metaErrors.dealer_name}</div>}
                  </div>

                  <div className="col-md-6">
                    <label className="aib-field-label" htmlFor="setup-agent-name">
                      Agent Name <span className="aib-field-optional">(optional)</span>
                    </label>
                    <div className="aib-input-wrap">
                      <Bot size={16} className="aib-input-icon" />
                      <input
                        id="setup-agent-name"
                        type="text"
                        className="aib-input"
                        value={alpflowMeta.agent_name}
                        onChange={(e) => updateMetaField('agent_name', e.target.value)}
                        placeholder={`Auto: ${autoAgentName}`}
                        maxLength={90}
                        disabled={busy}
                      />
                    </div>
                    <p className="aib-field-hint">
                      Leave blank to auto-name as <strong>{autoAgentName}</strong>.
                    </p>
                  </div>
                </div>
              </div>

              <div className="aib-card-divider" />

              <div className="aib-card-section">
                <div className="aib-section-head">
                  <div className="aib-section-badge">
                    <PhoneCall size={15} />
                  </div>
                  <div>
                    <h2 className="aib-section-title">Dealership Mapping &amp; Caller ID</h2>
                    <p className="aib-section-desc">
                      Map this agent to a dealership account and choose which caller ID it dials from.
                    </p>
                  </div>
                </div>

                <div className="row g-3">
                  <div className="col-12">
                    <label className="aib-field-label" htmlFor="setup-dealership-user">
                      Mapped Dealership <span className="aib-field-optional">(optional)</span>
                    </label>
                    <BuilderSelect
                      id="setup-dealership-user"
                      options={dealershipOptions}
                      value={alpflowMeta.user_id}
                      onChange={(val) => updateMetaField('user_id', val)}
                      placeholder="Unassigned (Global)"
                      searchPlaceholder="Search dealership user or email..."
                      icon={<Users size={16} />}
                      disabled={busy}
                    />
                  </div>

                  <div className="col-12">
                    <span className="aib-field-label">Caller ID Mode</span>
                    <div className="aib-caller-grid">
                      <button
                        type="button"
                        disabled={busy}
                        className={`aib-caller-card${alpflowMeta.calling_number_type === 'general' ? ' is-selected' : ''}`}
                        onClick={() => updateMetaField('calling_number_type', 'general')}
                      >
                        <div className="aib-caller-card-top">
                          <span className="aib-caller-icon">
                            <Globe size={16} />
                          </span>
                          <span className="aib-caller-radio" aria-hidden="true" />
                        </div>
                        <div className="aib-caller-title">General / Default Caller ID</div>
                        <div className="aib-caller-desc">Uses Alpflow&apos;s shared outbound calling pool.</div>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        className={`aib-caller-card${alpflowMeta.calling_number_type === 'dedicated' ? ' is-selected' : ''}`}
                        onClick={() => updateMetaField('calling_number_type', 'dedicated')}
                      >
                        <div className="aib-caller-card-top">
                          <span className="aib-caller-icon">
                            <PhoneCall size={16} />
                          </span>
                          <span className="aib-caller-radio" aria-hidden="true" />
                        </div>
                        <div className="aib-caller-title">Dedicated Calling Number</div>
                        <div className="aib-caller-desc">Pins a dedicated phone line to this dealership agent.</div>
                      </button>
                    </div>
                  </div>

                  {alpflowMeta.calling_number_type === 'dedicated' && (
                    <div className="col-12">
                      <label className="aib-field-label" htmlFor="setup-dedicated-number">
                        Dedicated Calling Number <span className="aib-q-req">*</span>
                      </label>
                      {callingNumbers.length > 0 ? (
                        <BuilderSelect
                          id="setup-dedicated-number"
                          options={callingNumberOptions}
                          value={alpflowMeta.calling_number}
                          onChange={(val) => updateMetaField('calling_number', val)}
                          placeholder="Select dedicated number..."
                          searchPlaceholder="Search number or label..."
                          icon={<PhoneCall size={16} />}
                          error={Boolean(metaErrors.calling_number)}
                          disabled={busy}
                        />
                      ) : (
                        <div className={`aib-input-wrap${metaErrors.calling_number ? ' is-error' : ''}`}>
                          <PhoneCall size={16} className="aib-input-icon" />
                          <input
                            id="setup-dedicated-number"
                            type="text"
                            className="aib-input"
                            value={alpflowMeta.calling_number}
                            onChange={(e) => updateMetaField('calling_number', e.target.value)}
                            placeholder="+9180XXXXXXXX"
                            maxLength={30}
                            disabled={busy}
                          />
                        </div>
                      )}
                      {metaErrors.calling_number && <div className="aib-q-error">{metaErrors.calling_number}</div>}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Right Column: Sticky Live Preview Card */}
            <aside className="aib-preview-col">
              <div className="aib-preview-card">
                <div className="aib-preview-top">
                  <div className="aib-preview-avatar">
                    <Bot size={20} />
                  </div>
                  <div className="aib-preview-heading">
                    <span className="aib-preview-kicker">Live Agent Preview</span>
                    <h3 className="aib-preview-name">{displayAgentName}</h3>
                  </div>
                </div>

                <div className="aib-preview-pills">
                  <span className={`aib-preview-pill${alpflowMeta.oem ? ' is-filled' : ''}`}>
                    {alpflowMeta.oem || 'OEM not selected'}
                  </span>
                  <span className={`aib-preview-pill${alpflowMeta.use_case ? ' is-filled' : ''}`}>
                    {alpflowMeta.use_case || 'Use case not selected'}
                  </span>
                </div>

                <dl className="aib-preview-list">
                  <div>
                    <dt>Dealer Name</dt>
                    <dd className={alpflowMeta.dealer_name.trim() ? '' : 'is-muted'}>
                      {alpflowMeta.dealer_name.trim() || 'Waiting for dealer name'}
                    </dd>
                  </div>
                  <div>
                    <dt>Mapped Dealership</dt>
                    <dd>{selectedUserLabel}</dd>
                  </div>
                  <div>
                    <dt>Caller ID</dt>
                    <dd>{callerIdSummary}</dd>
                  </div>
                </dl>

                <div className="aib-preview-next">
                  <div className="aib-preview-next-head">
                    <ShieldCheck size={15} />
                    <span>Setup Checklist</span>
                  </div>
                  <div className="d-grid gap-2 mt-2 small">
                    {[
                      { label: 'OEM Selected', ok: Boolean(alpflowMeta.oem) },
                      { label: 'Use Case Selected', ok: Boolean(alpflowMeta.use_case) },
                      { label: 'Dealer Name Added', ok: Boolean(alpflowMeta.dealer_name?.trim()) },
                      { label: 'Caller ID Configured', ok: alpflowMeta.calling_number_type !== 'dedicated' || Boolean(alpflowMeta.calling_number?.trim()) }
                    ].map((item) => (
                      <div key={item.label} className="d-flex align-items-center justify-content-between px-2 py-1 rounded-2" style={{ background: item.ok ? '#ECFDF3' : '#F8FAFC', border: `1px solid ${item.ok ? '#BBF7D0' : '#E2E8F0'}` }}>
                        <span className={item.ok ? 'text-success fw-semibold' : 'text-secondary'}>{item.label}</span>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: item.ok ? '#15803D' : '#94A3B8' }}>
                          {item.ok ? '✓ Ready' : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="aib-preview-next-text mt-2 mb-0">{nextStepHint}</p>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* ── STEP 2: USE-CASE DYNAMIC DETAILS ── */}
        {step === 'followups' && (
          <div className="d-grid gap-3">
            {/* Compact Context Header Strip + Simple / Advanced Switch + Auto-Sample */}
            <div className="aib-context-strip">
              <div className="d-flex flex-wrap align-items-center gap-2">
                <span className="aib-preview-pill is-filled">{alpflowMeta.oem}</span>
                <span className="aib-preview-pill is-filled">{alpflowMeta.use_case}</span>
                <span className="fw-bold text-dark small">{alpflowMeta.dealer_name}</span>
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold ms-1"
                  style={{ color: '#EE5C06' }}
                  onClick={() => setStep('basics')}
                >
                  Edit Setup
                </button>
              </div>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <button
                  type="button"
                  className={`btn btn-sm d-inline-flex align-items-center gap-1 ${step2Data.flowMode === 'pasted' && stage2Tab === 'flow' ? 'btn-primary' : 'btn-outline-warning text-dark'}`}
                  style={{ borderRadius: '9px', fontSize: '0.76rem', fontWeight: 700 }}
                  onClick={() => {
                    updateStep2({ flowMode: 'pasted' });
                    setStage2Tab('flow');
                  }}
                  disabled={busy}
                  title="Skip form boxes: paste a staged call script and auto-build everything"
                >
                  <Sparkles size={13} /> Express Script Mode
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-light border d-inline-flex align-items-center gap-1"
                  style={{ borderRadius: '9px', fontSize: '0.76rem', fontWeight: 600 }}
                  onClick={fillSampleDealershipData}
                  disabled={busy}
                  title="Pre-fill clean example values for this OEM & Use Case"
                >
                  <Wand2 size={13} color="#EE5C06" /> Fill Sample Data
                </button>
              </div>
            </div>

            {/* Clean 4-Tab Section Switcher */}
            <div className="aib-stage2-subtabs" role="tablist" aria-label="Agent configuration sections">
              {[
                {
                  id: 'models',
                  num: '1',
                  label: 'Showroom & Models',
                  hint: `${step2Data.selectedModels?.length || 0} models`,
                  hasErr: Boolean(errors.handoff_phone)
                },
                {
                  id: 'playbook',
                  num: '2',
                  label: `${alpflowMeta.use_case} Details`,
                  hint: `${(blueprint.questions || []).length} items`,
                  hasErr: Boolean(Object.keys(errors).some(k => k !== 'handoff_phone'))
                },
                {
                  id: 'flow',
                  num: '3',
                  label: 'Call Flow & Agent Name',
                  hint: `${(step2Data.flowSteps || []).length} steps`
                },
                {
                  id: 'fields',
                  num: '4',
                  label: 'Lead Data Fields',
                  hint: `${(step2Data.variables || []).length} selected`
                }
              ].map((t) => {
                const active = stage2Tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => { setStage2Tab(t.id); window.scrollTo(0, 0); }}
                    className={`aib-stage2-tab ${active ? 'is-active' : ''} ${t.hasErr ? 'has-error' : ''}`}
                  >
                    <span className="aib-stage2-tab-num">{t.num}</span>
                    <div className="text-start min-w-0">
                      <div className="aib-stage2-tab-title">{t.label}</div>
                      <div className="aib-stage2-tab-hint">{t.hint}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* SUB-TAB 1: SHOWROOM, MODELS & VOICE */}
            {stage2Tab === 'models' && (
              <div className="d-grid gap-3">
                <ModelPricingSelector
                  oem={alpflowMeta.oem}
                  showPricing={Boolean(blueprint.showModelPricing)}
                  pricingLabel={blueprint.pricingLabel || 'Model Pricing'}
                  segment={step2Data.segment}
                  selectedModels={step2Data.selectedModels}
                  priceMode={step2Data.priceMode}
                  modelPrices={step2Data.modelPrices}
                  onChange={patchStep2}
                  disabled={busy}
                />

                <BranchHoursEditor
                  dealerName={alpflowMeta.dealer_name}
                  branches={step2Data.branches}
                  hours={step2Data.hours}
                  voice={step2Data.voice}
                  simpleMode={simpleMode}
                  onChange={patchStep2}
                  disabled={busy}
                />
                {errors.handoff_phone && (
                  <div className="alert alert-danger py-2 px-3 small mb-0" style={{ borderRadius: '10px' }}>
                    {errors.handoff_phone}
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB 4: LEAD DATA FIELDS */}
            {stage2Tab === 'fields' && (
              <VariablePicker
                useCase={alpflowMeta.use_case}
                variables={step2Data.variables || []}
                onChange={patchStep2}
                disabled={busy}
              />
            )}

            {/* SUB-TAB 2: USE-CASE DETAILS, KNOWLEDGE & EXTRA Q&A */}
            {stage2Tab === 'playbook' && (
              <div className="d-grid gap-3">
                <section id="aib-step2-playbook" className="aib-step2-card">
                  <div className="aib-section-head">
                    <div className="aib-section-badge">
                      <ListChecks size={15} />
                    </div>
                    <div>
                      <h2 className="aib-section-title">{alpflowMeta.use_case} — Offer &amp; Policy Details</h2>
                      <p className="aib-section-desc">
                        Fill in what applies to your dealership. Everything is organized automatically for calls and Knowledge Search.
                      </p>
                    </div>
                  </div>

                  <div className="aib-clean-q-list">
                    {(blueprint.questions || []).map((q) => {
                      if (q.type === 'feedback_builder') {
                        const fbList = Array.isArray(step2Data.useCaseAnswers?.[q.id])
                          ? step2Data.useCaseAnswers[q.id]
                          : getFeedbackPresets(alpflowMeta.use_case);
                        return (
                          <div key={q.id} id={`q-${q.id}`} className="aib-clean-q-item">
                            <label className="aib-q-label mb-1">
                              {q.label}
                              {q.required && <span className="aib-q-req">*</span>}
                            </label>
                            {q.help && <p className="aib-q-help">{q.help}</p>}
                            <FeedbackQuestionBuilder
                              useCase={alpflowMeta.use_case}
                              questions={fbList}
                              onChange={(nextList) => updateUseCaseAnswer(q.id, nextList)}
                              disabled={busy}
                            />
                            {errors[q.id] && <div className="aib-q-error">{errors[q.id]}</div>}
                          </div>
                        );
                      }

                      return (
                        <div key={q.id} className="aib-clean-q-item">
                          <QuestionField
                            question={q}
                            value={step2Data.useCaseAnswers?.[q.id]}
                            error={errors[q.id]}
                            disabled={busy}
                            onChange={(val) => updateUseCaseAnswer(q.id, val)}
                          />
                        </div>
                      );
                    })}
                  </div>

                  <BuilderKnowledgePicker selected={knowledgeBases} onChange={setKnowledgeBases} disabled={busy} />
                </section>

                {!simpleMode && (
                  <CustomQaDrawer
                    customQas={step2Data.customQas || []}
                    onChange={(customQas) => patchStep2({ customQas })}
                    disabled={busy}
                  />
                )}
              </div>
            )}

            {/* SUB-TAB 3: CALL FLOW & PERSUASION */}
            {stage2Tab === 'flow' && (
              <FlowBuilder
                useCase={alpflowMeta.use_case}
                dealerName={alpflowMeta.dealer_name}
                language={step2Data.voice?.language || 'Hindi'}
                voiceGender={step2Data.voice?.voice_gender || 'female'}
                variables={step2Data.variables || []}
                flowMode={step2Data.flowMode || 'guided'}
                pastedFlowText={step2Data.pastedFlowText || ''}
                flowSteps={step2Data.flowSteps || []}
                branchRules={step2Data.branchRules || []}
                openingConfig={step2Data.openingConfig}
                persuasionConfig={step2Data.persuasionConfig}
                simpleMode={simpleMode}
                onChange={patchStep2}
                disabled={busy}
              />
            )}

          </div>
        )}

        {/* ── STEP 3: SCRIPT VS MAIN KNOWLEDGE BASE SPLIT REVIEW ── */}
        {step === 'review' && (
          <div className="d-grid gap-3">
            <Step3ReviewStudio
              alpflowMeta={alpflowMeta}
              step2Data={step2Data}
              step3Overrides={step3Overrides}
              splitPreview={splitPreview}
              knowledgeBases={knowledgeBases}
              selectedUserLabel={selectedUserLabel}
              callerIdSummary={callerIdSummary}
              displayAgentName={displayAgentName}
              onEditStep1={() => setStep('basics')}
              onEditStep2={() => setStep('followups')}
              onChangeOverrides={handleOverridesChange}
              busy={busy}
            />

            {limitText && (
              <div className="alert alert-info d-flex align-items-center gap-2 mb-0" style={{ borderRadius: '12px' }}>
                <Gift size={18} />
                <div className="small">
                  {sessionActive ? 'This build session is active; retrying does not start another session.' : limitText}
                </div>
              </div>
            )}

            {failedJob && (
              <div className="alert alert-danger d-flex align-items-center gap-2 mb-0" style={{ borderRadius: '12px' }}>
                <AlertCircle size={18} />
                <div><strong>The build failed:</strong> {failedJob.error || 'Please try again.'}</div>
              </div>
            )}
          </div>
        )}

        {/* ── STEP 4: BUILDING ── */}
        {step === 'building' && (
          <div className="card border-0 shadow-sm p-4 p-md-5 text-center" style={{ borderRadius: '18px' }} aria-live="polite">
            {failedJob ? (
              <div>
                <AlertCircle size={32} className="text-danger mb-2" />
                <h5 className="fw-bold text-dark">We couldn&apos;t build the agent</h5>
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
                  Anything you skip makes the agent say &ldquo;the team will confirm&rdquo; instead of guessing.
                </p>
              </div>
            ) : (
              <div>
                <Sparkles size={30} style={{ color: '#EE5C06' }} />
                <h5 className="fw-bold text-dark mt-2 mb-1">Building your agent…</h5>
                <p className="text-secondary small mb-4">Syncing RAG Knowledge Base and writing a concise voice script.</p>
                <ol className="list-unstyled d-grid gap-2 mx-auto text-start" style={{ maxWidth: 420 }}>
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
            <div className="d-flex align-items-center gap-2">
              {step !== 'basics' && (
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  style={{ borderRadius: '10px', fontWeight: 600 }}
                  onClick={() => {
                    if (step === 'review') {
                      setStep('followups');
                    } else if (step === 'followups' && stage2Tab !== 'models') {
                      const order = ['models', 'playbook', 'flow', 'fields'];
                      const prevIdx = order.indexOf(stage2Tab) - 1;
                      if (prevIdx >= 0) setStage2Tab(order[prevIdx]);
                      window.scrollTo(0, 0);
                    } else {
                      setStep('basics');
                    }
                  }}
                  disabled={busy}
                >
                  Back
                </button>
              )}
              {step === 'basics' && (
                <span className="build-footer-note">
                  {limitText ? `${limitText} · ` : ''}Draft auto-saved locally
                </span>
              )}
            </div>
            <div className="d-flex align-items-center gap-3">
              {step === 'basics' && (
                <button
                  type="button"
                  className="aib-primary-cta"
                  onClick={goStep2}
                  disabled={busy || config?.enabled === false}
                >
                  <span>Continue</span>
                  <ArrowRight size={16} />
                </button>
              )}
              {step === 'followups' && (() => {
                const isExpressReady = step2Data.flowMode === 'pasted' && String(step2Data.pastedFlowText || '').trim().length >= 20;
                const canReviewNow = stage2Tab === 'fields' || isExpressReady;
                if (canReviewNow) {
                  return (
                    <button
                      type="button"
                      className="aib-primary-cta"
                      onClick={goReview}
                      disabled={busy}
                    >
                      <span>{busy ? 'Preparing Script & RAG Split…' : 'Review Script & KB Split'}</span>
                      {!busy && <ArrowRight size={16} />}
                    </button>
                  );
                }
                const nextTabLabel = stage2Tab === 'models'
                  ? `${alpflowMeta.use_case === 'Service-Offer' ? 'Service Offer' : alpflowMeta.use_case} Details`
                  : stage2Tab === 'playbook'
                    ? 'Call Flow & Agent Name'
                    : 'Lead Data Fields';
                return (
                  <button
                    type="button"
                    className="aib-primary-cta"
                    onClick={() => {
                      const order = ['models', 'playbook', 'flow', 'fields'];
                      if (stage2Tab === 'playbook' && !validateStep2()) return;
                      const nextIdx = order.indexOf(stage2Tab) + 1;
                      if (nextIdx < order.length) setStage2Tab(order[nextIdx]);
                      window.scrollTo(0, 0);
                    }}
                    disabled={busy}
                  >
                    <span>Next: {nextTabLabel}</span>
                    <ArrowRight size={16} />
                  </button>
                );
              })()}
              {step === 'review' && (
                <button
                  type="button"
                  className="aib-primary-cta"
                  onClick={startBuild}
                  disabled={busy || limitReached || config?.enabled === false}
                >
                  <Sparkles size={15} />
                  <span>
                    {busy
                      ? (editingAgentId ? 'Updating agent…' : 'Starting build…')
                      : (editingAgentId ? 'Update Agent & Sync KB' : 'Build Agent & Sync KB')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
