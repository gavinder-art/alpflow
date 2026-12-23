import { useState, useRef } from 'react';
import {
  Sparkles,
  Send,
  Wand2,
  MessageSquare,
  FileText,
  Loader2,
  RotateCcw,
  BookOpen,
  ChevronDown,
  ChevronUp,
  AlertCircle
} from 'lucide-react';
import BuilderKnowledgePicker from '../BuilderKnowledgePicker';

const STARTER_SCRIPTS = [
  {
    id: 'service_reminder',
    label: 'Service Reminder',
    useCase: 'Paid Service',
    direction: 'outbound',
    script: `Opening: नमस्ते {{customer_name}} जी, मैं {{dealer_name}} से राधिका बोल रही हूँ। आपकी {{vehicle_model}} की सर्विस ड्यू है, क्या अभी बात हो सकती है?

Stage 1 — Check Vehicle Health:
Agent: आपकी गाड़ी अभी कैसी चल रही है जी, कोई आवाज़ या पिकअप की दिक्कत तो नहीं है?
- If ok -> Stage 2
- If issue -> empathize warmly and move to Stage 2

Stage 2 — Share Benefits & Ask Day Only:
Agent: हमारे वर्कशॉप में असली पार्ट्स के साथ पूरी जांच होती है और नज़दीकी एरिया में फ्री पिकअप सुविधा भी है। आप किस दिन गाड़ी भेज पाएंगे?
- Never guess morning/evening time unless customer tells themselves.

Facts & Timings:
- Workshop open Monday to Saturday 9:30 AM to 6:30 PM, closed Sunday.
- Free pickup and drop available within nearby city limits.

Objections:
- Bahar ka mechanic sasta hai -> सर, ऑथराइज़्ड वर्कशॉप में जेनुइन पार्ट्स और काम की वारंटी मिलती है, चेकअप से पहले टीम एस्टिमेट बता देती है।
- Abhi time nahi hai -> कोई बात नहीं जी, इस हफ्ते कौन सा दिन आपके लिए सही रहेगा?
- Service already ho gayi -> बहुत बढ़िया जी, अपडेट करने के लिए धन्यवाद। आपका दिन शुभ हो।`
  },
  {
    id: 'sales_enquiry',
    label: 'Sales Follow-Up',
    useCase: 'Sales-lead inquiry',
    direction: 'outbound',
    script: `Opening: नमस्ते {{customer_name}} जी, मैं {{dealer_name}} से मीरा बोल रही हूँ। आपने {{vehicle_model}} के लिए इन्क्वायरी की थी, क्या अभी एक मिनट बात हो सकती है?

Stage 1 — Discover Need:
Agent: जी धन्यवाद! आप गाड़ी अपने डेली कम्यूट के लिए देख रहे हैं या फैमिली यूज़ के लिए?

Stage 2 — Bridge to Test Ride / Visit:
Agent: फोन पर बताने से ज्यादा अच्छा अनुभव आपको टेस्ट राइड में मिलेगा जी। आप किस दिन शोरूम आना पसंद करेंगे?

Facts & Policies:
- Showroom open Monday to Saturday 10:00 AM to 7:00 PM, closed Sunday.
- Never quote exact on-road prices on call — say advisor will explain full breakup & EMI offers at showroom.

Objections:
- Price / EMI batao -> सही ऑन-रोड कीमत और कम डाउन पेमेंट ऑफर हमारे एडवाइज़र मॉडल और वेरिएंट के हिसाब से शोरूम विज़िट पर समझाएंगे जी।
- Kahin aur se le li -> बहुत-बहुत बधाई जी! समय देने के लिए धन्यवाद।`
  },
  {
    id: 'insurance_renewal',
    label: 'Insurance Renewal',
    useCase: 'Insurance Renewal',
    direction: 'outbound',
    script: `Opening: नमस्ते {{customer_name}} जी, मैं {{dealer_name}} इंश्योरेंस डेस्क से राधिका बोल रही हूँ। आपकी {{vehicle_model}} की पॉलिसी रिन्यूअल पर बात करनी थी, क्या अभी समय है?

Stage 1 — Verify Policy Status:
Agent: आपकी पॉलिसी इस महीने रिन्यू होने वाली है जी, कैशलेस और जीरो डेप ऑप्शन के लिए क्या हमारी टीम कॉल पर बेस्ट कोट शेयर करे?

Facts:
- Cashless claim facility and Zero Depreciation add-on available with partner insurers.
- Required docs: RC copy and old policy copy.

Objections:
- Online sasta mil raha hai -> जी बिल्कुल चेक कर सकते हैं, बस ध्यान रखिएगा कि डीलरशिप पॉलिसी में सेम आईडीवी और कैशलेस वर्कशॉप सपोर्ट सीधा मिलता है।
- Renew ho chuki hai -> ठीक है जी, जानकारी देने के लिए धन्यवाद। आपका दिन शुभ हो।`
  },
  {
    id: 'inbound_desk',
    label: 'Inbound Desk',
    useCase: 'Inbound Helpline / Reception',
    direction: 'inbound',
    script: `Opening: नमस्कार, {{dealer_name}} में आपका स्वागत है, मैं अनन्या बोल रही हूँ। बताइए आज मैं आपकी क्या सहायता कर सकती हूँ?

Stage 1 — Route by Caller Need:
- Breakdown / safety issue -> apologize warmly, advise pulling over safely, note location & say urgent team callback immediately.
- Service booking -> ask vehicle model and preferred open day.
- New vehicle enquiry -> note model & ask preferred showroom visit day.
- Complaint -> apologize calmly, note concern, zero sales pitch.

Facts:
- Open Monday to Saturday 9:30 AM to 6:30 PM, closed Sunday.`
  }
];

const QUICK_CHAT_EDITS = [
  'Sunday closed aur Mon-Sat timings add karo',
  'Tone aur soft & warm Hinglish me karo',
  'Agar customer price pooche to callback bolna hai add karo',
  'Pickup & drop objection add karo'
];

export default function ScriptChatPane({
  rawScript,
  onScriptChange,
  onCompile,
  onChatRefine,
  onLoadPreset,
  knowledgeBases = [],
  onKnowledgeBasesChange,
  chatHistory = [],
  compiling = false,
  refining = false,
  dealerName = '',
  compileError = '',
  disabled = false
}) {
  const [chatInput, setChatInput] = useState('');
  const [showPdfAttach, setShowPdfAttach] = useState(false);
  const [inlineError, setInlineError] = useState('');
  const textareaRef = useRef(null);

  const applyStarter = (starter) => {
    if (disabled) return;
    setInlineError('');
    const filled = starter.script.replace(/\{\{dealer_name\}\}/g, dealerName.trim() || 'हमारे शोरूम');
    onScriptChange(filled);
    onLoadPreset?.({ useCase: starter.useCase, callDirection: starter.direction }, filled);
  };

  const handleCompileClick = () => {
    if (busy) return;
    const text = String(rawScript || '');
    if (text.trim().length < 20) {
      setInlineError('Pehle kam se kam 20 characters ki script paste karein — ya upar ek Sample Template par click karein.');
      textareaRef.current?.focus();
      return;
    }
    setInlineError('');
    onCompile(text);
  };

  const handleChatSubmit = (e) => {
    e?.preventDefault?.();
    const msg = chatInput.trim();
    if (!msg || refining || disabled) return;
    setChatInput('');
    onChatRefine(msg);
  };

  const busy = compiling || refining || disabled;

  return (
    <div className="ss-pane ss-chat-pane">
      <div className="ss-pane-head">
        <div>
          <h3 className="ss-pane-title">
            <FileText size={16} /> Conversation Script, Models &amp; Objections
          </h3>
          <p className="ss-pane-sub">
            Flow, vehicle models, Excel price sheet, aur objections ek saath paste karein — RAG sab auto-organize kar dega.
          </p>
        </div>
        {rawScript?.trim() && (
          <button
            type="button"
            className="ss-ghost-btn"
            disabled={busy}
            onClick={() => onScriptChange('')}
            title="Clear script"
          >
            <RotateCcw size={13} /> Clear
          </button>
        )}
      </div>

      {/* Quick Start Script Chips */}
      <div className="ss-starter-bar">
        <span className="ss-sub-label">Sample Templates:</span>
        <div className="ss-starter-chips">
          {STARTER_SCRIPTS.map(st => (
            <button
              key={st.id}
              type="button"
              disabled={busy}
              className="ss-starter-chip"
              onClick={() => applyStarter(st)}
            >
              + {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Script Box */}
      <div className="ss-script-editor-wrap">
        <textarea
          ref={textareaRef}
          id="ss-raw-script-input"
          className="ss-script-textarea"
          rows={14}
          disabled={busy}
          value={rawScript}
          onChange={(e) => {
            if (inlineError) setInlineError('');
            onScriptChange(e.target.value);
          }}
          placeholder={`Yahan apni voice agent script paste karein (ya upar '+ Service Reminder' / '+ Sales Follow-Up' chip click karein)...\n\nTip: Opening line, vehicle models ('Strictly sell only: ...'), Excel price sheet aur Objections sab ek saath daal sakte hain.`}
        />
        {(inlineError || compileError) && (
          <div className="ss-inline-error" role="alert">
            <AlertCircle size={14} />
            <span>{inlineError || compileError}</span>
          </div>
        )}
        <div className="ss-script-footer-bar">
          <div className="ss-footer-left-tools">
            <span className="ss-char-count">
              {(rawScript || '').length.toLocaleString('en-IN')} chars · Unlimited
            </span>
            <button
              type="button"
              className={`ss-attach-pill${showPdfAttach || knowledgeBases.length ? ' is-active' : ''}`}
              disabled={busy}
              onClick={() => setShowPdfAttach(prev => !prev)}
            >
              <BookOpen size={12} /> Attach PDF / Link {knowledgeBases.length > 0 ? `(${knowledgeBases.length})` : ''}
              {showPdfAttach ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>
          <button
            type="button"
            id="ss-compile-btn"
            className="ss-primary-btn"
            disabled={busy}
            onClick={handleCompileClick}
          >
            {compiling ? <Loader2 size={15} className="ss-spin" /> : <Sparkles size={15} />}
            {compiling ? 'Compiling Flow & RAG...' : 'Compile Script & Extract X-Ray'}
          </button>
        </div>
      </div>

      {showPdfAttach && (
        <div className="ss-inline-kb-drawer">
          <BuilderKnowledgePicker
            selected={knowledgeBases}
            onChange={onKnowledgeBasesChange}
            disabled={disabled}
          />
        </div>
      )}

      {/* Conversational Script Co-Author Chat */}
      <div className="ss-coauthor-box">
        <div className="ss-coauthor-head">
          <MessageSquare size={14} /> Edit or Generate via Chat
          <span className="ss-muted-hint">(Script ko bol kar update karwayein)</span>
        </div>

        {chatHistory.length > 0 && (
          <div className="ss-coauthor-feed">
            {chatHistory.map((item, idx) => (
              <div key={idx} className={`ss-chat-msg is-${item.role}`}>
                <div className="ss-chat-bubble">
                  <div className="ss-chat-text">{item.text}</div>
                  {Array.isArray(item.patchSummary) && item.patchSummary.length > 0 && (
                    <ul className="ss-patch-list">
                      {item.patchSummary.map((p, pIdx) => <li key={pIdx}>{p}</li>)}
                    </ul>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="ss-quick-edits">
          {QUICK_CHAT_EDITS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={busy}
              className="ss-quick-edit-pill"
              onClick={() => onChatRefine(prompt)}
            >
              <Wand2 size={11} /> {prompt}
            </button>
          ))}
        </div>

        <form className="ss-chat-form" onSubmit={handleChatSubmit}>
          <input
            type="text"
            className="ss-chat-input"
            disabled={busy}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="e.g. 'Add Sunday off rule' ya 'Sir/Ma'am hata kar sirf Ji rakho'..."
          />
          <button
            type="submit"
            className="ss-send-btn"
            disabled={busy || !chatInput.trim()}
            title="Update script with AI"
          >
            {refining ? <Loader2 size={15} className="ss-spin" /> : <Send size={15} />}
          </button>
        </form>
      </div>
    </div>
  );
}
