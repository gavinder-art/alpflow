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
  AlertCircle,
  X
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
  'Add Sunday closed & Mon-Sat timings',
  'Make tone warmer & more polite',
  'Quote team callback when price is asked',
  'Add free pickup & drop objection'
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
  const [selectedStarterId, setSelectedStarterId] = useState('');
  const textareaRef = useRef(null);

  const applyStarter = (starter) => {
    if (disabled) return;
    setInlineError('');
    setSelectedStarterId(starter.id);
    const filled = starter.script.replace(/\{\{dealer_name\}\}/g, dealerName.trim() || 'हमारे शोरूम');
    onScriptChange(filled);
    onLoadPreset?.({ useCase: starter.useCase, callDirection: starter.direction }, filled);
    requestAnimationFrame(() => textareaRef.current?.focus());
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
            <FileText size={16} /> Conversation Script
          </h3>
          <p className="ss-pane-sub">
            Paste your flow, vehicle models, price table, and objections — or load a template below.
          </p>
        </div>
        {rawScript?.trim() && (
          <button
            type="button"
            className="ss-ghost-btn"
            disabled={busy}
            onClick={() => {
              setSelectedStarterId('');
              setInlineError('');
              onScriptChange('');
            }}
            title="Clear script"
          >
            <RotateCcw size={13} /> Clear
          </button>
        )}
      </div>

      {/* Quick Start Script Chips */}
      <div className="ss-starter-bar">
        <span className="ss-sub-label">Templates:</span>
        <div className="ss-starter-chips">
          {STARTER_SCRIPTS.map(st => (
            <button
              key={st.id}
              type="button"
              disabled={busy}
              className={`ss-starter-chip${selectedStarterId === st.id ? ' is-selected' : ''}`}
              onClick={() => applyStarter(st)}
            >
              {selectedStarterId === st.id ? `✓ ${st.label}` : `+ ${st.label}`}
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
            if (selectedStarterId) setSelectedStarterId('');
            onScriptChange(e.target.value);
          }}
          placeholder={`Paste your voice agent script here, or choose a template above...\n\nTip: You can include the opening greeting, vehicle models ('Strictly sell only: ...'), Excel price rows, and customer objections in one place.`}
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
              onClick={() => setShowPdfAttach(true)}
            >
              <BookOpen size={12} /> Attach Excel / PDF / Link {knowledgeBases.length > 0 ? `(${knowledgeBases.length})` : ''}
            </button>
          </div>
          <button
            type="button"
            id="ss-compile-btn"
            className="ss-primary-btn ss-compile-cta"
            disabled={busy}
            onClick={handleCompileClick}
          >
            {compiling ? <Loader2 size={15} className="ss-spin" /> : <Sparkles size={15} />}
            {compiling ? 'Compiling Script...' : 'Compile Script'}
          </button>
        </div>
      </div>

      {knowledgeBases.length > 0 && (
        <div className="ss-attached-kb-bar">
          <span className="ss-sub-label">Attached KBs:</span>
          {knowledgeBases.map(kb => (
            <span key={kb.knowledge_base_id} className="ss-attached-kb-chip">
              <span className="ss-attached-kb-name" title={kb.name}>{kb.name || 'Knowledge Base'}</span>
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove ${kb.name}`}
                onClick={() => onKnowledgeBasesChange(knowledgeBases.filter(x => x.knowledge_base_id !== kb.knowledge_base_id))}
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      {showPdfAttach && (
        <div
          className="ss-kb-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPdfAttach(false);
          }}
        >
          <div className="ss-kb-modal-card">
            <div className="ss-kb-modal-head">
              <div>
                <h4>Attach Knowledge Sources</h4>
                <p>Keep this agent&apos;s Excel sheets, pricing PDFs, links, and FAQs cleanly organized without crowding the editor.</p>
              </div>
              <button
                type="button"
                className="ss-kb-icon-close"
                aria-label="Close modal"
                onClick={() => setShowPdfAttach(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="ss-kb-modal-body">
              <BuilderKnowledgePicker
                selected={knowledgeBases}
                onChange={onKnowledgeBasesChange}
                disabled={disabled}
              />
            </div>
            <div className="ss-kb-modal-foot">
              <button
                type="button"
                className="ss-kb-btn is-primary"
                onClick={() => setShowPdfAttach(false)}
              >
                Done ({knowledgeBases.length} attached)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Conversational Script Co-Author Chat */}
      <div className="ss-coauthor-box">
        <div className="ss-coauthor-head">
          <MessageSquare size={14} /> Edit with AI Chat
          <span className="ss-muted-hint">(Describe any update cleanly)</span>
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
            placeholder="e.g. 'Add Sunday off rule' or 'Use respectful Ji instead of Sir/Ma'am'..."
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
