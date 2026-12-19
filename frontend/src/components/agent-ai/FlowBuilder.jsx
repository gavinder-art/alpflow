import { useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  RotateCcw,
  MessageSquareQuote,
  Pencil,
  Check,
  HeartHandshake,
  Volume2,
  Square,
  FileText,
  GitBranch
} from 'lucide-react';
import {
  CONVERSATION_STYLES,
  REASON_DISCOVERY_BY_USE_CASE,
  PERSUASION_TACTICS_LIBRARY,
  resolvePersuasionUseCaseKey,
  getTacticsForUseCase,
  getDefaultFlowForUseCase,
  getDefaultPersuasionConfig
} from '../../config/useCaseBlueprints';

const MAX_STEPS = 8;
const PERSONA_SUGGESTIONS_FEMALE = ['Radhika', 'Mahima', 'Meera', 'Priya'];
const PERSONA_SUGGESTIONS_MALE = ['Rohan', 'Aarav', 'Karan', 'Vikram'];

function computeWordCount(s) {
  return String(s || '')
    .replace(/\{\{[^{}]+\}\}/g, 'Name')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

const NATIVE_LANG_GREETINGS = {
  Marathi: ({ dealer, caller, isInbound, isDirect }) =>
    isInbound
      ? `नमस्कार, मी ${dealer} मधून ${caller ? `${caller} ` : ''}बोलतेय, तुम्हाला कशात मदत करू शकते?`
      : isDirect
        ? `नमस्कार {{customer_name}} जी, मी ${dealer} मधून ${caller ? `${caller} ` : ''}बोलतेय.. तुमच्या गाडीबाबत एक महत्वाचा कॉल होता, आता बोलू शकतो का?`
        : `नमस्कार {{customer_name}} जी, मी ${dealer} मधून ${caller ? `${caller} ` : ''}बोलतेय, आत्ता एक मिनिट बोलू शकतो का?`,
  Gujarati: ({ dealer, caller, isInbound, isDirect }) =>
    isInbound
      ? `નમસ્તે, હું ${dealer} માંથી ${caller ? `${caller} ` : ''}બોલું છું, આજે તમને શેમાં મદદ કરી શકું?`
      : isDirect
        ? `નમસ્તે {{customer_name}} જી, હું ${dealer} માંથી ${caller ? `${caller} ` : ''}બોલું છું.. તમારી ગાડી માટે વાત કરવી હતી, અત્યારે સમય છે?`
        : `નમસ્તે {{customer_name}} જી, હું ${dealer} માંથી ${caller ? `${caller} ` : ''}બોલું છું, અત્યારે એક મિનિટ વાત થઈ શકે?`,
  Bengali: ({ dealer, caller, isInbound }) =>
    isInbound
      ? `নমস্কার, আমি ${dealer} থেকে ${caller ? `${caller} ` : ''}বলছি, কীভাবে সাহায্য করতে পারি?`
      : `নমস্কার {{customer_name}} জি, আমি ${dealer} থেকে ${caller ? `${caller} ` : ''}বলছি, এখন কি এক মিনিট কথা বলতে পারি?`,
  Tamil: ({ dealer, caller, isInbound }) =>
    isInbound
      ? `வணக்கம், நான் ${dealer}-இல் இருந்து ${caller ? `${caller} ` : ''}பேசுகிறேன், என்ன உதவி வேண்டும்?`
      : `வணக்கம் {{customer_name}}, நான் ${dealer}-இல் இருந்து ${caller ? `${caller} ` : ''}பேசுகிறேன், ஒரு நிமிடம் பேசலாமா?`,
  Telugu: ({ dealer, caller, isInbound }) =>
    isInbound
      ? `నమస్కారం, నేను ${dealer} నుండి ${caller ? `${caller} ` : ''}మాట్లాడుతున్నాను, మీకు ఎలా సహాయం చేయగలను?`
      : `నమస్కారం {{customer_name}} గారు, నేను ${dealer} నుండి ${caller ? `${caller} ` : ''}మాట్లాడుతున్నాను, ఒక నిమిషం మాట్లాడవచ్చా?`,
  Kannada: ({ dealer, caller, isInbound }) =>
    isInbound
      ? `ನಮಸ್ಕಾರ, ನಾನು ${dealer} ಇಂದ ${caller ? `${caller} ` : ''}ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ, ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?`
      : `ನಮಸ್ಕಾರ {{customer_name}}, ನಾನು ${dealer} ಇಂದ ${caller ? `${caller} ` : ''}ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ, ಒಂದು ನಿಮಿಷ ಮಾತನಾಡಬಹುದೇ?`,
  Malayalam: ({ dealer, caller, isInbound }) =>
    isInbound
      ? `നമസ്കാരം, ഞാൻ ${dealer}-ൽ നിന്ന് ${caller ? `${caller} ` : ''}സംസാരിക്കുന്നു, എന്ത് സഹായമാണ് വേണ്ടത്?`
      : `നമസ്കാരം {{customer_name}}, ഞാൻ ${dealer}-ൽ നിന്ന് ${caller ? `${caller} ` : ''}സംസാരിക്കുന്നു, ഒരു മിനിറ്റ് സംസാരിക്കാമോ?`,
  Punjabi: ({ dealer, caller, isInbound }) =>
    isInbound
      ? `ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਮੈਂ ${dealer} ਤੋਂ ${caller ? `${caller} ` : ''}ਬੋਲ ਰਹੀ ਹਾਂ, ਦੱਸੋ ਕੀ ਮਦਦ ਕਰ ਸਕਦੀ ਹਾਂ?`
      : `ਸਤ ਸ੍ਰੀ ਅਕਾਲ {{customer_name}} ਜੀ, ਮੈਂ ${dealer} ਤੋਂ ${caller ? `${caller} ` : ''}ਬੋਲ ਰਹੀ ਹਾਂ, ਕੀ ਹੁਣ ਇੱਕ ਮਿੰਟ ਗੱਲ ਹੋ ਸਕਦੀ ਹੈ?`
};

const NATIVE_LANG_REASON_HINTS = {
  Marathi: 'काही हरकत नाही जी, फक्त समजून घेण्यासाठी विचारतेय — आत्ता पुढे न जाण्याचे काय कारण आहे?',
  Gujarati: 'કોઈ વાંધો નહીં જી, બસ સમજવા પૂછું છું — અત્યારે આગળ ન વધવાનું શું કારણ છે?',
  Bengali: 'কোনো অসুবিধা নেই জি, শুধু জানার জন্য জিজ্ঞেস করছি — এখন না করার কোনো বিশেষ কারণ আছে কি?',
  Tamil: 'பரவாயில்லை ஜி, புரிந்துகொள்ள கேட்கிறேன் — இப்போது வேண்டாம் என்பதற்கு என்ன காரணம்?',
  Telugu: 'పర్వాలేదు గారు, తెలుసుకోవడానికి అడుగుతున్నాను — ఇప్పుడు ఆలస్యం చేయడానికి కారణం ఏమిటి?',
  Kannada: 'ತೊಂದರೆಯಿಲ್ಲ ಜಿ, ತಿಳಿದುಕೊಳ್ಳಲು ಕೇಳುತ್ತಿದ್ದೇನೆ — ಈಗ ಬೇಡ ಎನ್ನಲು ಮುಖ್ಯ ಕಾರಣವೇನು?',
  Malayalam: 'സാരമില്ല ജി, മനസ്സിലാക്കാൻ ചോദിക്കുകയാണ് — ഇപ്പോൾ വേണ്ട എന്ന് കരുതാൻ എന്താണ് കാരണം?',
  Punjabi: 'ਕੋਈ ਗੱਲ ਨਹੀਂ ਜੀ, ਬੱਸ ਸਮਝਣ ਲਈ ਪੁੱਛ ਰਹੀ ਹਾਂ — ਹੁਣੇ ਨਾ ਕਰਨ ਦਾ ਕੀ ਕਾਰਨ ਹੈ?'
};

function buildAutoGreetingPreview({ dealerName, useCase, language, personaName = '', voiceGender = 'female', openerMode = 'auto_recommended' }) {
  const dealer = dealerName || 'Showroom';
  const caller = String(personaName || '').trim();
  const uc = String(useCase || '').toLowerCase();
  const isInbound = uc.includes('inbound') || uc.includes('helpline');
  const isDirect = openerMode === 'direct_purpose';
  const isSales = /sales|cold|offer|enquiry|inquiry/.test(uc) && !uc.includes('service');
  const isServiceOffer = uc.includes('service-offer') || uc.includes('service_offer');
  const verb = voiceGender === 'male' ? 'बोल रहा हूँ' : 'बोल रही हूँ';
  const introHindi = caller ? `${dealer} से ${caller} ${verb}` : `${dealer} से ${verb}`;
  const introEn = caller ? `this is ${caller} calling from ${dealer}` : `I am calling from ${dealer}`;

  if (NATIVE_LANG_GREETINGS[language]) {
    return NATIVE_LANG_GREETINGS[language]({ dealer, caller, isInbound, isDirect });
  }

  if (language === 'English') {
    if (isInbound) return `Hello, ${introEn}. How may I assist you today?`;
    if (isDirect && isSales) return `Hello {{customer_name}}, ${introEn}. You had enquired with us — are you looking to buy a vehicle soon?`;
    if (isDirect && isServiceOffer) return `Hello {{customer_name}}, ${introEn}. Your {{vehicle_model}} is due for service and we have a special workshop offer running — would you like to book a day?`;
    if (isDirect) return `Hello {{customer_name}}, ${introEn} regarding your {{vehicle_model}}. Could we help schedule your visit this week?`;
    if (isSales) return `Hello {{customer_name}}, ${introEn}. Could we take one minute to speak?`;
    return `Hello {{customer_name}}, ${introEn} regarding your vehicle. How may I assist you today?`;
  }

  if (isInbound) {
    return `नमस्कार जी, मैं ${introHindi}, बताइए आज आपकी किस काम में मदद कर सकती हूँ?`;
  }
  if (isDirect && isSales) {
    return `नमस्ते {{customer_name}} जी, मैं ${introHindi}.. आपने नई गाड़ी की इन्क्वायरी की थी, क्या आप अभी गाड़ी लेने का प्लान कर रहे हैं?`;
  }
  if (isDirect && isServiceOffer) {
    return `नमस्ते {{customer_name}} जी, मैं ${introHindi}.. आपकी {{vehicle_model}} की सर्विस ड्यू है और वर्कशॉप पर खास ऑफर चल रहा है, किस दिन आना चाहेंगे?`;
  }
  if (isDirect) {
    return `नमस्ते {{customer_name}} जी, मैं ${introHindi}.. आपकी {{vehicle_model}} की सर्विस पर बात करनी थी, आप किस दिन आ पाएंगे?`;
  }
  if (isSales) {
    return `नमस्ते {{customer_name}} जी, मैं ${introHindi}, क्या अभी एक मिनट बात हो सकती है?`;
  }
  if (isServiceOffer) {
    return `नमस्ते {{customer_name}} जी, मैं ${introHindi}, आपकी गाड़ी की सर्विस और खास वर्कशॉप ऑफर पर बात करनी थी, क्या अभी समय है?`;
  }
  if (uc.includes('feedback')) {
    return `नमस्ते {{customer_name}} जी, मैं ${introHindi}, आपके हाल के अनुभव पर फीडबैक लेने के लिए कॉल कर रही हूँ, क्या अभी बात हो सकती है?`;
  }
  if (uc.includes('insurance')) {
    return `नमस्ते {{customer_name}} जी, मैं ${caller ? `${dealer} इंश्योरेंस डेस्क से ${caller} ${verb}` : `${dealer} इंश्योरेंस डेस्क से ${verb}`}, आपकी पॉलिसी रिन्यूअल पर बात करनी थी, क्या अभी समय है?`;
  }
  return `नमस्ते {{customer_name}} जी, मैं ${introHindi}, आपकी गाड़ी की सर्विस ड्यू है, क्या इस हफ्ते स्लॉट बुक कर लें?`;
}

export default function FlowBuilder({
  useCase = '',
  dealerName = '',
  language = 'Hindi',
  voiceGender = 'female',
  variables = [],
  flowMode = 'guided',
  pastedFlowText = '',
  flowSteps = [],
  branchRules = [],
  openingConfig = { mode: 'auto_recommended', personaName: '', customLine: '' },
  persuasionConfig = null,
  simpleMode = false,
  onChange,
  disabled = false
}) {
  const [expandedStepId, setExpandedStepId] = useState(null);
  const [showAllTactics, setShowAllTactics] = useState(false);
  const [showTacticsInSimple, setShowTacticsInSimple] = useState(false);
  const [samplePreviewMode, setSamplePreviewMode] = useState(false);
  const [speakingPreview, setSpeakingPreview] = useState(false);
  const customOpenerInputRef = useRef(null);
  const customOpenerCursorRef = useRef(null);
  const [newRuleKind, setNewRuleKind] = useState('customer_reply');
  const [newRuleTrigger, setNewRuleTrigger] = useState('');
  const [newRuleAction, setNewRuleAction] = useState('');
  const [showBranchComposer, setShowBranchComposer] = useState(false);

  const steps = useMemo(
    () => (Array.isArray(flowSteps) && flowSteps.length ? flowSteps : getDefaultFlowForUseCase(useCase)),
    [flowSteps, useCase]
  );
  const activeOpening = openingConfig && typeof openingConfig === 'object'
    ? openingConfig
    : { mode: 'auto_recommended', personaName: '', customLine: '' };

  const resolvedPersuasionKey = resolvePersuasionUseCaseKey(useCase);
  const reasonMeta = REASON_DISCOVERY_BY_USE_CASE[resolvedPersuasionKey] || REASON_DISCOVERY_BY_USE_CASE.Other;

  const activePersuasion = useMemo(() => {
    const fallback = getDefaultPersuasionConfig(useCase);
    if (
      persuasionConfig &&
      typeof persuasionConfig === 'object' &&
      (!persuasionConfig.useCaseTag || persuasionConfig.useCaseTag === resolvedPersuasionKey)
    ) {
      return { ...fallback, ...persuasionConfig, useCaseTag: resolvedPersuasionKey };
    }
    return fallback;
  }, [persuasionConfig, useCase, resolvedPersuasionKey]);

  const previewGreetingText = useMemo(() => {
    if (activeOpening.mode === 'custom_opener' && activeOpening.customLine?.trim()) {
      return activeOpening.customLine.trim();
    }
    return buildAutoGreetingPreview({
      dealerName,
      useCase,
      language,
      personaName: activeOpening.personaName,
      voiceGender,
      openerMode: activeOpening.mode
    });
  }, [activeOpening, dealerName, useCase, language, voiceGender]);

  const greetingWordCount = useMemo(
    () => computeWordCount(activeOpening.mode === 'custom_opener' ? activeOpening.customLine : previewGreetingText),
    [activeOpening, previewGreetingText]
  );

  const renderedGreetingPreview = useMemo(() => {
    if (!samplePreviewMode) return previewGreetingText;
    return String(previewGreetingText || '')
      .replace(/\{\{\s*customer_name\s*\}\}/gi, 'Rajesh')
      .replace(/\{\{\s*vehicle_model\s*\}\}/gi, 'Creta')
      .replace(/\{\{\s*service_type\s*\}\}/gi, 'पहली फ्री सर्विस')
      .replace(/\{\{\s*[^{}]+\s*\}\}/g, 'Sample')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }, [previewGreetingText, samplePreviewMode]);

  const toggleAudioPreview = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (speakingPreview) {
      window.speechSynthesis.cancel();
      setSpeakingPreview(false);
      return;
    }
    const langCodeMap = {
      Hindi: 'hi-IN', English: 'en-IN', Marathi: 'mr-IN', Gujarati: 'gu-IN',
      Bengali: 'bn-IN', Tamil: 'ta-IN', Telugu: 'te-IN', Kannada: 'kn-IN',
      Malayalam: 'ml-IN', Punjabi: 'pa-IN'
    };
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(renderedGreetingPreview.replace(/\{\{[^{}]+\}\}/g, 'Rajesh'));
    utter.lang = langCodeMap[language] || 'hi-IN';
    utter.rate = 0.96;
    utter.onend = () => setSpeakingPreview(false);
    utter.onerror = () => setSpeakingPreview(false);
    setSpeakingPreview(true);
    window.speechSynthesis.speak(utter);
  };

  const personaChips = voiceGender === 'male' ? PERSONA_SUGGESTIONS_MALE : PERSONA_SUGGESTIONS_FEMALE;

  const updateStepsList = (nextSteps) => onChange({ flowSteps: nextSteps.slice(0, MAX_STEPS) });
  const updateOpening = (patch) => onChange({ openingConfig: { ...activeOpening, ...patch } });
  const updatePersuasion = (patch) => onChange({ persuasionConfig: { ...activePersuasion, ...patch } });
  const updateBranchRules = (next) => onChange({ branchRules: next.slice(0, 12) });

  const addBranchRule = () => {
    const trig = newRuleTrigger.trim();
    const act = newRuleAction.trim();
    if (!trig || !act || disabled) return;
    updateBranchRules([
      ...(Array.isArray(branchRules) ? branchRules : []),
      { id: `br_${Date.now().toString(36)}`, kind: newRuleKind, trigger: trig, action: act }
    ]);
    setNewRuleTrigger('');
    setNewRuleAction('');
    setShowBranchComposer(false);
  };

  const insertPastedSnippet = (snippet) => {
    if (disabled) return;
    const cur = String(pastedFlowText || '').trimEnd();
    onChange({ flowMode: 'pasted', pastedFlowText: cur ? `${cur}\n${snippet}` : snippet });
  };

  const loadSamplePastedFlow = () => {
    const sampleDealer = dealerName || 'Our Dealership';
    const sample = [
      `1. Greet warmly as ${activeOpening.personaName || 'Ananya'} from ${sampleDealer} and clearly state the reason (${useCase || 'dealership support'}).`,
      `2. Listen to customer need or query first — answer directly using showroom facts without rushing.`,
      `3. Ask only what changes the next step (e.g. preferred visit day — no pressure on arrival time).`,
      `4. Close warmly: request noted and ${sampleDealer} team will call to confirm.`,
      `If customer says mehenga hai / local mechanic is cheaper -> Explain ${sampleDealer} genuine parts, trained mechanics, and transparent upfront estimate before work.`,
      `If customer asks Sunday open timings -> Check showroom schedule cleanly in Knowledge Base and answer without inventing.`
    ].join('\n');
    onChange({ flowMode: 'pasted', pastedFlowText: sample });
  };

  const moveStep = (idx, delta) => {
    const target = idx + delta;
    if (disabled || target < 0 || target >= steps.length) return;
    const copy = [...steps];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    updateStepsList(copy);
  };

  const updateStepField = (idx, patch) => {
    updateStepsList(steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const addCustomGoal = () => {
    if (disabled || steps.length >= MAX_STEPS) return;
    const newId = `step_${Date.now().toString(36)}`;
    const next = [
      ...steps,
      {
        id: newId,
        title: `Goal ${steps.length + 1}`,
        goal: 'Share helpful context or understand the customer need naturally.',
        sayHint: ''
      }
    ];
    updateStepsList(next);
    setExpandedStepId(newId);
  };

  const removeStep = (idx) => {
    if (disabled || steps.length <= 1) return;
    updateStepsList(steps.filter((_, i) => i !== idx));
  };

  const resetDefaults = () => {
    if (disabled) return;
    onChange({
      flowSteps: getDefaultFlowForUseCase(useCase),
      persuasionConfig: getDefaultPersuasionConfig(useCase)
    });
    setExpandedStepId(null);
  };

  const toggleTactic = (tacticId) => {
    if (disabled) return;
    const cur = new Set(activePersuasion.selectedTactics || []);
    if (cur.has(tacticId)) cur.delete(tacticId);
    else cur.add(tacticId);
    updatePersuasion({ selectedTactics: [...cur] });
  };

  const insertGreetingVar = (varKey) => {
    if (disabled) return;
    const token = `{{${varKey}}}`;
    const cur = activeOpening.customLine || '';
    const el = customOpenerInputRef.current;
    const fallbackPos = customOpenerCursorRef.current;
    const start = el && typeof el.selectionStart === 'number'
      ? el.selectionStart
      : (typeof fallbackPos?.start === 'number' ? fallbackPos.start : cur.length);
    const end = el && typeof el.selectionEnd === 'number'
      ? el.selectionEnd
      : (typeof fallbackPos?.end === 'number' ? fallbackPos.end : start);

    const before = cur.slice(0, start);
    const after = cur.slice(end);
    const needLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needTrailingSpace = after.length > 0 && !/^[\s,।.!?]/.test(after);
    const inserted = `${needLeadingSpace ? ' ' : ''}${token}${needTrailingSpace ? ' ' : ''}`;
    const nextLine = `${before}${inserted}${after}`;
    const nextCaret = before.length + (needLeadingSpace ? 1 : 0) + token.length;

    updateOpening({
      mode: 'custom_opener',
      customLine: nextLine
    });
    customOpenerCursorRef.current = { start: nextCaret, end: nextCaret };
    setTimeout(() => {
      const target = customOpenerInputRef.current;
      if (target) {
        target.focus();
        try {
          target.setSelectionRange(nextCaret, nextCaret);
        } catch {
          // Ignore selection errors on unsupported input states
        }
      }
    }, 0);
  };

  const recommendedTactics = useMemo(() => {
    const tailored = getTacticsForUseCase(useCase);
    if (showAllTactics) return PERSUASION_TACTICS_LIBRARY;
    const tailoredIds = new Set(tailored.map(t => t.id));
    return PERSUASION_TACTICS_LIBRARY.filter(
      t => tailoredIds.has(t.id) || (activePersuasion.selectedTactics || []).includes(t.id)
    );
  }, [useCase, showAllTactics, activePersuasion.selectedTactics]);

  const reasonSampleText = language === 'English'
    ? (activePersuasion.reasonCheckEnglish || reasonMeta.englishReasonCheck)
    : NATIVE_LANG_REASON_HINTS[language]
      ? NATIVE_LANG_REASON_HINTS[language]
      : (activePersuasion.reasonCheckHindi || reasonMeta.hindiReasonCheck);

  const handleTogglePersuasion = (checked) => {
    if (disabled) return;
    const currentSelected = Array.isArray(activePersuasion.selectedTactics) ? activePersuasion.selectedTactics : [];
    const defaultIds = getTacticsForUseCase(useCase).map(t => t.id);
    updatePersuasion({
      useCaseTag: resolvedPersuasionKey,
      askReasonOnNo: checked,
      selectedTactics: checked && currentSelected.length === 0 ? defaultIds : currentSelected
    });
  };

  const activeStyleMeta = CONVERSATION_STYLES.find(s => s.value === activePersuasion.conversationStyle) || CONVERSATION_STYLES[0];

  return (
    <section id="aib-step2-flow" className="aib-step2-card">
      <div className="aib-section-head">
        <div className="aib-section-badge">
          <Sparkles size={15} />
        </div>
        <div className="flex-grow-1">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <h2 className="aib-section-title mb-0">Call Flow, Agent Name &amp; Persuasion</h2>
            <span className="aib-tool-pill is-active">
              {activeStyleMeta?.label || 'Adaptive Human Reasoning'}
            </span>
          </div>
          <p className="aib-section-desc mb-0 mt-1">
            Set how the agent speaks, introduces itself, and handles customers naturally instead of following a rigid script.
          </p>
        </div>
      </div>

      <div className="aib-flow-stack">
        {/* 1. Calling Style Cards */}
        <div>
          <div className="aib-flow-block-label">How Should the Agent Handle Conversations?</div>
          <div className="aib-style-grid">
            {CONVERSATION_STYLES.map((st) => {
              const active = activePersuasion.conversationStyle === st.value;
              return (
                <button
                  key={st.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => updatePersuasion({ conversationStyle: st.value })}
                  className={`aib-style-card ${active ? 'is-selected' : ''}`}
                >
                  <div className="aib-style-card-top">
                    <span className="aib-style-title">{st.label}</span>
                    {active ? <span className="aib-style-badge">Active</span> : <span className="aib-style-dot" aria-hidden="true" />}
                  </div>
                  <div className="aib-style-desc">{st.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Opening Line & Spoken Persona Name */}
        <div className="aib-flow-opener">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div className="d-flex align-items-center gap-2 min-w-0">
              <MessageSquareQuote size={16} color="#EE5C06" className="flex-shrink-0" />
              <span className="fw-bold text-dark" style={{ fontSize: '0.86rem' }}>Opening Line</span>
              <span className="text-secondary" style={{ fontSize: '0.76rem' }}>(First line spoken on call)</span>
            </div>
            <div className="aib-var-tabs">
              <button
                type="button"
                disabled={disabled}
                onClick={() => updateOpening({ mode: 'auto_recommended' })}
                className={`aib-var-tab ${activeOpening.mode !== 'custom_opener' ? 'is-active' : ''}`}
              >
                Auto (Recommended)
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => updateOpening({
                  mode: 'custom_opener',
                  customLine: activeOpening.customLine || buildAutoGreetingPreview({
                    dealerName,
                    useCase,
                    language,
                    personaName: activeOpening.personaName,
                    voiceGender,
                    openerMode: 'auto_recommended'
                  })
                })}
                className={`aib-var-tab ${activeOpening.mode === 'custom_opener' ? 'is-active' : ''}`}
              >
                Write Custom
              </button>
            </div>
          </div>

          <div className="aib-persona-row">
            <label htmlFor="flow-persona-name" className="mb-0" style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
              Agent Name on Call:
            </label>
            <input
              id="flow-persona-name"
              type="text"
              disabled={disabled}
              className="aib-input-inline"
              placeholder="e.g. Radhika, Mahima"
              value={activeOpening.personaName || ''}
              onChange={(e) => updateOpening({ personaName: e.target.value })}
            />
            <div className="aib-persona-chips">
              {personaChips.map((name) => {
                const chosen = String(activeOpening.personaName || '').trim().toLowerCase() === name.toLowerCase();
                return (
                  <button
                    key={name}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateOpening({ personaName: chosen ? '' : name })}
                    className={`aib-persona-chip ${chosen ? 'is-selected' : ''}`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>

          {activeOpening.mode === 'custom_opener' ? (
            <div className="mt-1 d-flex flex-column gap-2">
              <div className="aib-greeting-preview p-2" style={{ background: '#ffffff', border: '1.5px solid #EE5C06' }}>
                <input
                  ref={customOpenerInputRef}
                  type="text"
                  disabled={disabled}
                  className="form-control form-control-sm border-0 shadow-none flex-grow-1 px-2"
                  style={{ fontSize: '0.88rem', fontWeight: 500, background: 'transparent' }}
                  placeholder="Write your exact opening greeting..."
                  value={activeOpening.customLine || ''}
                  onChange={(e) => {
                    customOpenerCursorRef.current = { start: e.target.selectionStart, end: e.target.selectionEnd };
                    updateOpening({ customLine: e.target.value });
                  }}
                  onClick={(e) => {
                    customOpenerCursorRef.current = { start: e.target.selectionStart, end: e.target.selectionEnd };
                  }}
                  onKeyUp={(e) => {
                    customOpenerCursorRef.current = { start: e.target.selectionStart, end: e.target.selectionEnd };
                  }}
                  onSelect={(e) => {
                    customOpenerCursorRef.current = { start: e.target.selectionStart, end: e.target.selectionEnd };
                  }}
                />
                <div className="d-flex align-items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    className="btn btn-sm btn-light border d-inline-flex align-items-center gap-1"
                    style={{ borderRadius: '8px', fontSize: '0.72rem', fontWeight: 600, padding: '3px 8px' }}
                    onClick={toggleAudioPreview}
                    title="Hear greeting aloud using browser speech"
                  >
                    {speakingPreview ? <><Square size={11} /> Stop</> : <><Volume2 size={12} /> Listen</>}
                  </button>
                  <span className={`aib-word-pill ${greetingWordCount > 25 ? 'is-over' : ''}`}>
                    {greetingWordCount} words
                  </span>
                </div>
              </div>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <span className="text-secondary" style={{ fontSize: '0.74rem', fontWeight: 600 }}>Insert field at cursor:</span>
                <button
                  type="button"
                  disabled={disabled}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertGreetingVar('customer_name')}
                  className="aib-persona-chip"
                >
                  + Customer Name
                </button>
                {(variables || []).slice(0, 4).map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    disabled={disabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertGreetingVar(v.key)}
                    className="aib-persona-chip"
                  >
                    + {v.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="aib-greeting-preview">
              <span className="flex-grow-1">&ldquo;{renderedGreetingPreview}&rdquo;</span>
              <div className="d-flex align-items-center gap-1 flex-shrink-0">
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 px-2 text-decoration-none fw-semibold"
                  style={{ fontSize: '0.72rem', color: '#475569' }}
                  onClick={() => setSamplePreviewMode(v => !v)}
                  title="Switch between sample caller name and Excel placeholder tag"
                >
                  {samplePreviewMode ? 'Show {{tag}}' : 'Show Sample Name'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-light border d-inline-flex align-items-center gap-1"
                  style={{ borderRadius: '8px', fontSize: '0.72rem', fontWeight: 600, padding: '3px 8px' }}
                  onClick={toggleAudioPreview}
                  title="Hear greeting aloud using browser speech"
                >
                  {speakingPreview ? <><Square size={11} /> Stop</> : <><Volume2 size={12} /> Listen</>}
                </button>
                <span className={`aib-word-pill ${greetingWordCount > 25 ? 'is-over' : ''}`}>
                  {greetingWordCount} words
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 3. Conversation Flow Mode Switch + Guided Steps OR Alternative Paste Box */}
        <div>
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3 p-3 rounded-3" style={{ background: '#f8fafc', border: '1px solid #d9e0ea' }}>
            <div>
              <div className="fw-bold text-dark" style={{ fontSize: '0.86rem' }}>
                Choose How to Set Your Conversation Flow
              </div>
              <div className="text-secondary" style={{ fontSize: '0.75rem' }}>
                Build step-by-step cards OR paste your own flow/objections directly (automatically adapted to {dealerName || 'your dealership'} &amp; {useCase || 'use case'} in RAG).
              </div>
            </div>
            <div className="aib-var-tabs" role="tablist" aria-label="Conversation flow input mode">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange({ flowMode: 'guided' })}
                className={`aib-var-tab ${flowMode !== 'pasted' ? 'is-active' : ''}`}
              >
                <Sparkles size={12} className="me-1" />
                Guided Steps ({steps.length})
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange({ flowMode: 'pasted' })}
                className={`aib-var-tab ${flowMode === 'pasted' ? 'is-active' : ''}`}
              >
                <FileText size={12} className="me-1" />
                Paste Custom Flow &amp; Objections
              </button>
            </div>
          </div>

          {flowMode === 'pasted' ? (
            <div className="p-3 rounded-3 bg-white border" style={{ borderRadius: '14px' }}>
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <label htmlFor="flow-pasted-box" className="fw-bold text-dark mb-0" style={{ fontSize: '0.86rem' }}>
                  Paste Conversation Flow &amp; Custom Objections
                </label>
                <div className="d-flex flex-wrap gap-1">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={loadSamplePastedFlow}
                    className="btn btn-sm btn-outline-primary"
                    style={{ borderRadius: '8px', fontSize: '0.74rem', fontWeight: 600 }}
                  >
                    Load Example Outline
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => insertPastedSnippet(`${String(pastedFlowText || '').split('\n').filter(Boolean).length + 1}. Ask customer preference cleanly...`)}
                    className="btn btn-sm btn-light border"
                    style={{ borderRadius: '8px', fontSize: '0.74rem', fontWeight: 600 }}
                  >
                    + Insert Step
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => insertPastedSnippet('If customer says <objection> -> Calm reply adapted to dealership & invite next step.')}
                    className="btn btn-sm btn-light border"
                    style={{ borderRadius: '8px', fontSize: '0.74rem', fontWeight: 600 }}
                  >
                    + Insert Objection Rule
                  </button>
                </div>
              </div>
              <textarea
                id="flow-pasted-box"
                rows={8}
                disabled={disabled}
                className="form-control"
                style={{ borderRadius: '11px', fontSize: '0.86rem', lineHeight: 1.55 }}
                placeholder={`Paste how your call should flow in Hindi, Hinglish, or English...\n\nExample:\n1. Introduce clearly and mention why calling\n2. Check vehicle condition / requirement first\n3. Invite for workshop/showroom day (day only)\n\nIf customer says local mechanic is cheaper -> Explain authorised genuine parts & upfront estimate before work\nIf customer asks Sunday open -> Answer strictly from Knowledge Base`}
                value={pastedFlowText}
                onChange={(e) => onChange({ flowMode: 'pasted', pastedFlowText: e.target.value })}
                maxLength={8000}
              />
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-2 text-secondary" style={{ fontSize: '0.75rem' }}>
                <span>
                  Smart RAG Split: Flow steps guide live conversation cleanly, while any pasted &ldquo;If customer says -&gt;&rdquo; rules + {dealerName || 'dealership'} ({useCase || 'use case'}) objection playbooks are auto-chunked into the Knowledge Base.
                </span>
                <span className="fw-semibold">{String(pastedFlowText || '').length} / 8000 chars</span>
              </div>
            </div>
          ) : (
            <>
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <div>
                  <div className="fw-bold text-dark" style={{ fontSize: '0.86rem' }}>
                    Call Goals ({steps.length})
                  </div>
                  <div className="text-secondary" style={{ fontSize: '0.76rem', marginTop: 2 }}>
                    Flexible targets, not a stiff script — if the customer brings up a topic early, the agent handles it naturally.
                  </div>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={resetDefaults}
                    className="aib-action-pill is-ghost"
                  >
                    <RotateCcw size={13} /> Reset Default
                  </button>
                  <button
                    type="button"
                    disabled={disabled || steps.length >= MAX_STEPS}
                    onClick={addCustomGoal}
                    className="aib-action-pill"
                  >
                    <Plus size={14} /> Add Goal
                  </button>
                </div>
              </div>

          <div className="aib-flow-timeline">
            {steps.map((step, idx) => {
              const isOpen = expandedStepId === step.id;
              return (
                <div key={step.id || idx} className={`aib-flow-step-card ${isOpen ? 'is-open' : ''}`}>
                  <div className="aib-flow-step-row">
                    <button
                      type="button"
                      className="aib-flow-step-trigger"
                      onClick={() => setExpandedStepId(isOpen ? null : step.id)}
                    >
                      <span className="aib-flow-step-num">{idx + 1}</span>
                      <div className="aib-flow-step-text">
                        <div className="fw-bold text-dark" style={{ fontSize: '0.85rem' }}>
                          {step.title || `Goal ${idx + 1}`}
                        </div>
                        <div className="text-secondary" style={{ fontSize: '0.76rem', lineHeight: 1.4, marginTop: 2 }}>
                          {step.goal}
                        </div>
                      </div>
                    </button>

                    <div className="d-flex align-items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        disabled={disabled || idx === 0}
                        onClick={() => moveStep(idx, -1)}
                        className="aib-flow-icon-btn"
                        title="Move Up"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={disabled || idx === steps.length - 1}
                        onClick={() => moveStep(idx, 1)}
                        className="aib-flow-icon-btn"
                        title="Move Down"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedStepId(isOpen ? null : step.id)}
                        className="aib-flow-icon-btn"
                        title={isOpen ? 'Done' : 'Edit goal'}
                      >
                        <Pencil size={13} />
                      </button>
                      {steps.length > 1 && (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => removeStep(idx)}
                          className="aib-flow-icon-btn text-danger"
                          title="Remove goal"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {isOpen && (
                    <div className="aib-flow-step-edit">
                      <div className="row g-2">
                        <div className="col-md-4">
                          <label className="aib-persuasion-sublabel">Goal Title</label>
                          <input
                            type="text"
                            disabled={disabled}
                            className="aib-input-clean"
                            value={step.title || ''}
                            onChange={(e) => updateStepField(idx, { title: e.target.value })}
                          />
                        </div>
                        <div className="col-md-8">
                          <label className="aib-persuasion-sublabel">What to Cover</label>
                          <input
                            type="text"
                            disabled={disabled}
                            className="aib-input-clean"
                            value={step.goal || ''}
                            onChange={(e) => updateStepField(idx, { goal: e.target.value })}
                          />
                        </div>
                      </div>
                      <div>
                        <input
                          type="text"
                          disabled={disabled}
                          className="aib-input-clean"
                          placeholder="Optional phrasing hint — leave blank to let the AI adapt naturally"
                          value={step.sayHint || ''}
                          onChange={(e) => updateStepField(idx, { sayHint: e.target.value })}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
            </>
          )}
        </div>

        {/* 3b. Conditional IF / THEN Branch Rules (Wired for Advanced Controls) */}
        {(!simpleMode || (Array.isArray(branchRules) && branchRules.length > 0)) && (
          <div className="p-3 rounded-3 bg-white border" style={{ borderRadius: '14px' }}>
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
              <div className="d-flex align-items-center gap-2">
                <GitBranch size={15} color="#EE5C06" />
                <span className="fw-bold text-dark" style={{ fontSize: '0.84rem' }}>
                  Conditional IF / THEN Rules ({Array.isArray(branchRules) ? branchRules.length : 0})
                </span>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => setShowBranchComposer(v => !v)}
                className="aib-action-pill"
              >
                <Plus size={13} /> Add IF / THEN Rule
              </button>
            </div>
            {Array.isArray(branchRules) && branchRules.length > 0 && (
              <div className="d-grid gap-2 mb-2">
                {branchRules.map((br, bi) => (
                  <div key={br.id || bi} className="d-flex justify-content-between align-items-center gap-2 p-2 rounded-2 bg-light border small">
                    <div>
                      <span className="badge bg-warning-subtle text-dark me-2">
                        {br.kind === 'data_field' ? 'IF Lead Data' : 'IF Customer Says'}
                      </span>
                      <strong>{br.trigger}</strong> <span className="text-secondary">→ {br.action}</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-danger"
                      onClick={() => updateBranchRules(branchRules.filter((_, idx) => idx !== bi))}
                      disabled={disabled}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {showBranchComposer && (
              <div className="row g-2 align-items-end pt-2 border-top">
                <div className="col-md-3">
                  <select
                    className="form-select form-select-sm"
                    value={newRuleKind}
                    onChange={(e) => setNewRuleKind(e.target.value)}
                  >
                    <option value="customer_reply">IF Customer Says</option>
                    <option value="data_field">IF Lead Data</option>
                  </select>
                </div>
                <div className="col-md-4">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g. Service Type is 3rd Free"
                    value={newRuleTrigger}
                    onChange={(e) => setNewRuleTrigger(e.target.value)}
                  />
                </div>
                <div className="col-md-4">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g. Mention AMC renewal offer"
                    value={newRuleAction}
                    onChange={(e) => setNewRuleAction(e.target.value)}
                  />
                </div>
                <div className="col-md-1">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary w-100"
                    onClick={addBranchRule}
                    disabled={!newRuleTrigger.trim() || !newRuleAction.trim()}
                  >
                    Add
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4. When Customer Says "No" or Hesitates */}
        <div className="aib-persuasion-card">
          <div className="aib-persuasion-head">
            <div className="d-flex align-items-center gap-3 min-w-0">
              <span className="aib-persuasion-icon">
                <HeartHandshake size={18} />
              </span>
              <div className="min-w-0">
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <span className="fw-bold text-dark" style={{ fontSize: '0.86rem' }}>
                    When Customer Says &ldquo;No&rdquo; or Hesitates
                  </span>
                  <span className="aib-tool-pill is-active">
                    Tailored for {useCase || 'General'}
                  </span>
                </div>
                <div className="text-secondary" style={{ fontSize: '0.76rem', marginTop: 2 }}>
                  {!activePersuasion.askReasonOnNo && String(useCase || '').toLowerCase().includes('feedback')
                    ? 'Disabled by default for survey calls so customers don’t feel pushed. Turn ON only for gentle dissatisfaction recovery.'
                    : 'Instead of cutting the call immediately, gently ask why and address their concern once like a human advisor.'}
                </div>
              </div>
            </div>

            <label className="aib-switch-label mb-0">
              <input
                type="checkbox"
                className="visually-hidden"
                disabled={disabled}
                checked={Boolean(activePersuasion.askReasonOnNo)}
                onChange={(e) => handleTogglePersuasion(e.target.checked)}
              />
              <span className={`aib-switch-track ${activePersuasion.askReasonOnNo ? 'is-on' : ''}`} aria-hidden="true">
                <span className="aib-switch-thumb" />
              </span>
              <span>Ask Reason &amp; Convince Gently</span>
            </label>
          </div>

          {activePersuasion.askReasonOnNo && (
            <div className="aib-persuasion-body">
              <div>
                <label htmlFor="flow-reason-check-q" className="aib-persuasion-sublabel">
                  Gentle Reason-Check Question <span className="fw-normal text-secondary">(Asked on soft &ldquo;No&rdquo; / hesitation)</span>
                </label>
                <input
                  id="flow-reason-check-q"
                  type="text"
                  disabled={disabled}
                  className="aib-input-clean"
                  value={language === 'English'
                    ? (activePersuasion.reasonCheckEnglish || '')
                    : language === 'Hindi'
                      ? (activePersuasion.reasonCheckHindi || '')
                      : (activePersuasion.reasonCheckCustomLang || NATIVE_LANG_REASON_HINTS[language] || '')}
                  placeholder={reasonSampleText}
                  onChange={(e) => updatePersuasion(
                    language === 'English'
                      ? { reasonCheckEnglish: e.target.value }
                      : language === 'Hindi'
                        ? { reasonCheckHindi: e.target.value }
                        : { reasonCheckCustomLang: e.target.value }
                  )}
                />
              </div>

              <div>
                <div className="aib-tactics-head">
                  <span className="aib-persuasion-sublabel mb-0">
                    How to Convince Based on Customer&rsquo;s Reason ({(activePersuasion.selectedTactics || []).length} active · plus OEM/Dealer RAG Objections)
                  </span>
                  {simpleMode ? (
                    <button
                      type="button"
                      className="aib-link-btn"
                      onClick={() => setShowTacticsInSimple(v => !v)}
                    >
                      {showTacticsInSimple ? 'Hide tactics grid' : 'Customize tactics'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="aib-link-btn"
                      onClick={() => setShowAllTactics(v => !v)}
                    >
                      {showAllTactics ? 'Show recommended only' : `Show all tactics (${PERSUASION_TACTICS_LIBRARY.length})`}
                    </button>
                  )}
                </div>

                {(!simpleMode || showTacticsInSimple) && (
                <div className="aib-tactics-grid">
                  {recommendedTactics.map((tac) => {
                    const selected = (activePersuasion.selectedTactics || []).includes(tac.id);
                    const [triggerPart, ...restParts] = String(tac.label || '').split('→');
                    const actionPart = restParts.join('→').trim();
                    return (
                      <button
                        key={tac.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleTactic(tac.id)}
                        className={`aib-tactic-card ${selected ? 'is-selected' : ''}`}
                      >
                        <span className="aib-tactic-check" aria-hidden="true">
                          {selected && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span className="aib-tactic-copy">
                          <div className="aib-tactic-trigger">{triggerPart.trim()}</div>
                          {actionPart && <div className="aib-tactic-action">{actionPart}</div>}
                        </span>
                      </button>
                    );
                  })}
                </div>
                )}
              </div>

              <div>
                <label htmlFor="flow-extra-persuasion" className="aib-persuasion-sublabel">
                  Extra Dealership Persuasion Note <span className="fw-normal text-secondary">(Optional)</span>
                </label>
                <input
                  id="flow-extra-persuasion"
                  type="text"
                  disabled={disabled}
                  className="aib-input-clean"
                  placeholder={reasonMeta.notePlaceholder || 'e.g. Mention 5-year warranty, free wash, or zero processing fee'}
                  value={activePersuasion.customObjectionNote || ''}
                  onChange={(e) => updatePersuasion({ customObjectionNote: e.target.value })}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
