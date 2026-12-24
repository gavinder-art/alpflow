import { useState } from 'react';
import {
  Building2,
  Bot,
  Globe,
  Mic,
  PhoneForwarded,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  PhoneIncoming,
  SlidersHorizontal,
  Plus,
  X
} from 'lucide-react';
import BuilderSelect from '../BuilderSelect';
import { AGENT_OEMS, AGENT_USE_CASES } from '../../../config/constants';
import { AGENT_LANGUAGES } from '../../../config/agentBuilderQuestions';

export default function StudioEssentialsBar({
  essentials,
  onChange,
  disabled = false
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showLangPicker, setShowLangPicker] = useState(false);

  const primaryLang = essentials.language || 'Hindi';
  const additional = Array.isArray(essentials.additionalLanguages) ? essentials.additionalLanguages : [];
  const advCount = (essentials.handoffMode === 'transfer' ? 1 : 0)
    + (essentials.callingNumberType === 'dedicated' && essentials.callingNumber ? 1 : 0)
    + (essentials.oem && essentials.oem !== 'Other' ? 1 : 0)
    + (essentials.useCase && essentials.useCase !== 'Other' ? 1 : 0)
    + (essentials.honorificStyle === 'respectful_titles' ? 1 : 0);

  const toggleExtraLang = (lang) => {
    if (disabled || lang === primaryLang) return;
    const exists = additional.includes(lang);
    const next = exists ? additional.filter(l => l !== lang) : [...additional, lang];
    onChange({ additionalLanguages: next });
  };

  return (
    <section className="ss-essentials-card">
      <div className="ss-essentials-row-top">
        {/* Business / Dealer Name */}
        <div className="ss-field ss-col-dealer">
          <label className="ss-label" htmlFor="ss-dealer-name">
            <span className="ss-label-icon"><Building2 size={13} /></span>
            Business / Dealer Name <span className="ss-req">*</span>
          </label>
          <input
            id="ss-dealer-name"
            type="text"
            className="ss-input"
            placeholder="e.g. Sahil Honda, Kadam Bajaj"
            value={essentials.dealerName || ''}
            disabled={disabled}
            onChange={(e) => onChange({ dealerName: e.target.value })}
          />
        </div>

        {/* Agent Display Name */}
        <div className="ss-field ss-col-agent">
          <label className="ss-label" htmlFor="ss-agent-name">
            <span className="ss-label-icon"><Bot size={13} /></span>
            Agent Name <span className="ss-opt-tag">(optional)</span>
          </label>
          <input
            id="ss-agent-name"
            type="text"
            className="ss-input"
            placeholder="Auto-named from script if blank"
            value={essentials.agentName || ''}
            disabled={disabled}
            onChange={(e) => onChange({ agentName: e.target.value })}
          />
        </div>

        {/* Direction */}
        <div className="ss-field ss-col-dir">
          <span className="ss-label">Call Type</span>
          <div className="ss-segmented">
            <button
              type="button"
              disabled={disabled}
              className={`ss-seg-btn${essentials.callDirection !== 'inbound' ? ' is-active' : ''}`}
              onClick={() => onChange({ callDirection: 'outbound' })}
            >
              <ArrowUpRight size={14} /> Outbound
            </button>
            <button
              type="button"
              disabled={disabled}
              className={`ss-seg-btn${essentials.callDirection === 'inbound' ? ' is-active' : ''}`}
              onClick={() => onChange({ callDirection: 'inbound' })}
            >
              <PhoneIncoming size={14} /> Inbound
            </button>
          </div>
        </div>

        {/* Primary Language */}
        <div className="ss-field ss-col-lang">
          <label className="ss-label" htmlFor="ss-primary-lang">
            <span className="ss-label-icon"><Globe size={13} /></span>
            Primary Language
          </label>
          <BuilderSelect
            id="ss-primary-lang"
            options={AGENT_LANGUAGES}
            value={primaryLang}
            disabled={disabled}
            onChange={(val) => onChange({
              language: val,
              additionalLanguages: additional.filter(l => l !== val)
            })}
          />
        </div>

        {/* Voice Gender */}
        <div className="ss-field ss-col-voice">
          <span className="ss-label">
            <span className="ss-label-icon"><Mic size={13} /></span>
            Voice
          </span>
          <div className="ss-segmented">
            <button
              type="button"
              disabled={disabled}
              className={`ss-seg-btn${essentials.voiceGender !== 'male' ? ' is-active' : ''}`}
              onClick={() => onChange({ voiceGender: 'female' })}
            >
              Female
            </button>
            <button
              type="button"
              disabled={disabled}
              className={`ss-seg-btn${essentials.voiceGender === 'male' ? ' is-active' : ''}`}
              onClick={() => onChange({ voiceGender: 'male' })}
            >
              Male
            </button>
          </div>
        </div>
      </div>

      {/* Slim Extras Strip (Only selected languages shown inline; picker opens cleanly on demand) */}
      <div className="ss-essentials-subrow">
        <div className="ss-extra-langs">
          <button
            type="button"
            disabled={disabled}
            className={`ss-toggle-adv-btn${showLangPicker ? ' is-open' : ''}`}
            onClick={() => {
              setShowLangPicker(p => !p);
              setShowAdvanced(false);
            }}
          >
            <Plus size={13} />
            Extra Languages
            {additional.length > 0 && <span className="ss-count-dot">{additional.length}</span>}
            {showLangPicker ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {additional.length > 0 && (
            <div className="ss-lang-chips">
              {additional.map(lang => (
                <span key={lang} className="ss-chip is-selected ss-chip-removable">
                  {lang}
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Remove ${lang}`}
                    onClick={() => toggleExtraLang(lang)}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className={`ss-toggle-adv-btn${showAdvanced ? ' is-open' : ''}`}
          onClick={() => {
            setShowAdvanced(prev => !prev);
            setShowLangPicker(false);
          }}
        >
          <SlidersHorizontal size={13} />
          Advanced Settings
          {advCount > 0 && <span className="ss-count-dot">{advCount}</span>}
          {showAdvanced ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {showLangPicker && (
        <div className="ss-lang-popover">
          <div className="ss-lang-popover-head">
            <span>Select additional languages the agent can switch to mid-call:</span>
            <button type="button" className="ss-kb-btn" onClick={() => setShowLangPicker(false)}>Done</button>
          </div>
          <div className="ss-lang-chips">
            {AGENT_LANGUAGES.filter(l => l !== primaryLang).map(lang => (
              <button
                key={lang}
                type="button"
                disabled={disabled}
                className={`ss-chip${additional.includes(lang) ? ' is-selected' : ''}`}
                onClick={() => toggleExtraLang(lang)}
              >
                {additional.includes(lang) ? `✓ ${lang}` : `+ ${lang}`}
              </button>
            ))}
          </div>
        </div>
      )}

      {showAdvanced && (
        <div className="ss-advanced-drawer">
          <div className="ss-adv-grid">
            <div className="ss-field">
              <span className="ss-label">Customer Addressing</span>
              <div className="ss-segmented">
                <button
                  type="button"
                  disabled={disabled}
                  className={`ss-seg-btn${essentials.honorificStyle !== 'respectful_titles' ? ' is-active' : ''}`}
                  onClick={() => onChange({ honorificStyle: 'ji_only' })}
                >
                  "जी" Only
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  className={`ss-seg-btn${essentials.honorificStyle === 'respectful_titles' ? ' is-active' : ''}`}
                  onClick={() => onChange({ honorificStyle: 'respectful_titles' })}
                >
                  जी / Sir / Ma'am
                </button>
              </div>
            </div>

            <div className="ss-field">
              <span className="ss-label"><PhoneForwarded size={12} /> Human Escalation</span>
              <div className="ss-segmented">
                <button
                  type="button"
                  disabled={disabled}
                  className={`ss-seg-btn${essentials.handoffMode !== 'transfer' ? ' is-active' : ''}`}
                  onClick={() => onChange({ handoffMode: 'callback', handoffPhone: '' })}
                >
                  Team Callback
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  className={`ss-seg-btn${essentials.handoffMode === 'transfer' ? ' is-active' : ''}`}
                  onClick={() => onChange({ handoffMode: 'transfer' })}
                >
                  Live Transfer
                </button>
              </div>
            </div>

            {essentials.handoffMode === 'transfer' && (
              <>
                <div className="ss-field">
                  <label className="ss-label">Transfer Phone (+91...)</label>
                  <input
                    type="text"
                    className="ss-input"
                    placeholder="+919876543210"
                    value={essentials.handoffPhone || ''}
                    disabled={disabled}
                    onChange={(e) => onChange({ handoffPhone: e.target.value })}
                  />
                </div>
                <div className="ss-field">
                  <label className="ss-label">Transfer Department</label>
                  <input
                    type="text"
                    className="ss-input"
                    placeholder="e.g. Service Desk"
                    value={essentials.handoffDepartment || ''}
                    disabled={disabled}
                    onChange={(e) => onChange({ handoffDepartment: e.target.value })}
                  />
                </div>
              </>
            )}

            <div className="ss-field">
              <span className="ss-label">Caller ID Line</span>
              <div className="ss-segmented">
                <button
                  type="button"
                  disabled={disabled}
                  className={`ss-seg-btn${essentials.callingNumberType !== 'dedicated' ? ' is-active' : ''}`}
                  onClick={() => onChange({ callingNumberType: 'general', callingNumber: '' })}
                >
                  General Pool
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  className={`ss-seg-btn${essentials.callingNumberType === 'dedicated' ? ' is-active' : ''}`}
                  onClick={() => onChange({ callingNumberType: 'dedicated' })}
                >
                  Dedicated #
                </button>
              </div>
            </div>

            {essentials.callingNumberType === 'dedicated' && (
              <div className="ss-field">
                <label className="ss-label">Dedicated Calling Number</label>
                <input
                  type="text"
                  className="ss-input"
                  placeholder="+91..."
                  value={essentials.callingNumber || ''}
                  disabled={disabled}
                  onChange={(e) => onChange({ callingNumber: e.target.value })}
                />
              </div>
            )}

            <div className="ss-field">
              <label className="ss-label">Brand / OEM</label>
              <BuilderSelect
                options={AGENT_OEMS}
                value={essentials.oem || 'Other'}
                disabled={disabled}
                onChange={(val) => onChange({ oem: val })}
              />
            </div>

            <div className="ss-field">
              <label className="ss-label">Use Case Category</label>
              <BuilderSelect
                options={AGENT_USE_CASES}
                value={essentials.useCase || 'Other'}
                disabled={disabled}
                onChange={(val) => onChange({ useCase: val })}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
