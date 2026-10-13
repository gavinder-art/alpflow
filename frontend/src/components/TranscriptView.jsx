import React, { useState } from 'react';

function TranscriptView({ transcript, title = "View Call Transcript" }) {
  const [transcriptExpanded, setTranscriptExpanded] = useState(true);

  const isInternalOrSystemMessage = (sender = '', text = '') => {
    const s = (sender || '').toLowerCase().trim();
    const t = (text || '').toLowerCase().trim();

    if (!t) return true;

    // Filter by system sender roles
    if (['system', 'internal', 'tool', 'function', 'reasoning', 'prompt', 'developer', 'instruction'].includes(s)) {
      return true;
    }

    // Filter out system messages, inactive notices, tools, reasoning, STT hints, and LLM internal instructions
    const systemPatterns = [
      'user has been inactive',
      'inactivity message',
      'generate a message',
      'generate a polite response',
      'end_call tool',
      'end_call',
      'internal prompt',
      'system prompt',
      'reasoning:',
      'thought:',
      '[system]',
      '[internal]',
      'tool_call',
      'tool_result',
      'executing tool',
      'function call',
      'confidence in stt',
      'stt was low',
      'stt confidence',
      'did not understand it clearly',
      'did not understand',
      'ask the user to repeat',
      'asking the user to repeat',
      'you should generate',
      'the user said',
      'the agent did not understand',
      'speech recognition',
      'low confidence',
      'system instruction',
      'internal instruction',
      'prompt instruction',
      'assistant context',
      'context injection',
      'system note',
      'internal note',
      'ai note'
    ];

    for (const pattern of systemPatterns) {
      if (t.includes(pattern)) {
        return true;
      }
    }

    // Regex patterns for AI system notes / prompt instructions in transcripts
    const regexPatterns = [
      /the user said .* but the agent/i,
      /confidence in (stt|speech|asr|recognition)/i,
      /you should generate (a|an)?\s*(polite|response|message|reply)/i,
      /ask (the )?user to (repeat|clarify|rephrase)/i,
      /asking (the )?user to (repeat|clarify|rephrase)/i,
      /agent did not understand/i,
      /stt was low/i,
      /low confidence/i,
      /user said .* agent/i
    ];

    for (const reg of regexPatterns) {
      if (reg.test(t)) {
        return true;
      }
    }

    return false;
  };

  const normalizeSpeaker = (rawSpeaker = '') => {
    const s = rawSpeaker.toLowerCase().trim();
    if (['agent', 'ai', 'bot', 'robylon', 'assistant', 'system-agent', 'telephony-agent'].some(k => s.includes(k))) {
      return { isAgent: true, label: 'Agent' };
    }
    if (['user', 'customer', 'caller', 'client', 'human', 'person'].some(k => s.includes(k))) {
      return { isAgent: false, label: 'Customer' };
    }
    return { isAgent: true, label: 'Agent' };
  };

  const formatTimestamp = (rawTs, fallbackIndex) => {
    if (rawTs) {
      if (typeof rawTs === 'string' && /^\[?\d{1,2}:\d{2}(:\d{2})?(\s*[ap]m)?\]?$/i.test(rawTs.trim())) {
        return rawTs.trim().replace(/^\[|\]$/g, '');
      }
      try {
        const date = new Date(rawTs);
        if (!isNaN(date.getTime())) {
          return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
      } catch (err) {
        // fallback
      }
    }
    const totalSeconds = fallbackIndex * 12 + 5;
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const parseTranscript = (transcriptData) => {
    if (!transcriptData) return [];

    let rawList = [];

    if (typeof transcriptData === 'string') {
      const trimmed = transcriptData.trim();
      if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            rawList = parsed;
          } else if (parsed && typeof parsed === 'object') {
            rawList = [parsed];
          }
        } catch (e) {
          rawList = null;
        }
      }
    } else if (Array.isArray(transcriptData)) {
      rawList = transcriptData;
    }

    if (rawList && rawList.length > 0) {
      const results = [];
      rawList.forEach((msg, index) => {
        if (!msg) return;
        let sender = msg.sender || msg.role || msg.speaker || msg.prefix || '';
        let body = msg.message || msg.content || msg.text || msg.body || '';
        let ts = msg.ts || msg.time || msg.timestamp || msg.created_at || '';

        if (typeof msg === 'string') {
          body = msg;
          sender = '';
        }

        if (isInternalOrSystemMessage(sender, body)) return;

        const { isAgent, label } = normalizeSpeaker(sender);
        const timeStr = formatTimestamp(ts, index);

        results.push({
          senderLabel: label,
          body,
          isAgent,
          timeStr
        });
      });
      return results;
    }

    if (typeof transcriptData === 'string') {
      const lines = transcriptData.split(/\r?\n/);
      const items = [];
      let currentItem = null;

      const isSpeakerToken = (str) => {
        const s = str.trim().toLowerCase().replace(/^\[|\]|:$/g, '');
        return ['agent', 'user', 'customer', 'ai', 'system', 'robylon', 'assistant', 'caller', 'human'].includes(s);
      };

      const isTimestampToken = (str) => {
        const s = str.trim();
        return /^\[?\d{1,2}:\d{2}(:\d{2})?(\s*[ap]m)?\]?$/i.test(s);
      };

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const inlineTsMatch = line.match(/^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*\[?([^:]+)\]?:\s*(.*)$/);
        const inlineSpeakerMatch = line.match(/^\[?([^:]+)\]?:\s*(.*)$/);

        if (inlineTsMatch) {
          if (currentItem) items.push(currentItem);
          currentItem = {
            sender: inlineTsMatch[2],
            bodyLines: [inlineTsMatch[3]],
            timeStr: inlineTsMatch[1]
          };
          continue;
        }

        if (inlineSpeakerMatch && isSpeakerToken(inlineSpeakerMatch[1])) {
          if (currentItem) items.push(currentItem);
          currentItem = {
            sender: inlineSpeakerMatch[1],
            bodyLines: [inlineSpeakerMatch[2]],
            timeStr: ''
          };
          continue;
        }

        if (isSpeakerToken(line)) {
          if (currentItem) items.push(currentItem);
          currentItem = {
            sender: line,
            bodyLines: [],
            timeStr: ''
          };
          continue;
        }

        if (isTimestampToken(line)) {
          if (currentItem) {
            currentItem.timeStr = line.replace(/^\[|\]$/g, '');
          }
          continue;
        }

        if (currentItem) {
          currentItem.bodyLines.push(line);
        } else {
          currentItem = {
            sender: 'agent',
            bodyLines: [line],
            timeStr: ''
          };
        }
      }

      if (currentItem) {
        items.push(currentItem);
      }

      const results = [];
      items.forEach((item, idx) => {
        const body = item.bodyLines.join('\n').trim();
        if (isInternalOrSystemMessage(item.sender, body)) return;

        const { isAgent, label } = normalizeSpeaker(item.sender);
        const timeStr = formatTimestamp(item.timeStr, idx);

        results.push({
          senderLabel: label,
          body,
          isAgent,
          timeStr
        });
      });

      return results;
    }

    return [];
  };

  const parsedMessages = parseTranscript(transcript);

  return (
    <div className="transcript-accordion-container rounded-3 overflow-hidden">
      <button
        type="button"
        className={`accordion-header ${transcriptExpanded ? 'expanded' : ''}`}
        onClick={() => setTranscriptExpanded(!transcriptExpanded)}
      >
        <span className="accordion-title">{title}</span>
        <svg
          className={`accordion-arrow-icon ${transcriptExpanded ? 'rotate-180' : ''}`}
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
        >
          <polyline points="6 9 12 15 18 9"></polyline>
        </svg>
      </button>

      {transcriptExpanded && (
        <div className="accordion-content-body">
          {parsedMessages && parsedMessages.length > 0 ? (
            <div className="transcript-chat-list">
              {parsedMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`transcript-chat-row ${msg.isAgent ? 'agent-row' : 'customer-row'}`}
                >
                  <div className="transcript-chat-bubble">
                    <span className="speaker-label">{msg.senderLabel}</span>
                    <div className="message-content">{msg.body}</div>
                    {msg.timeStr && (
                      <div className="message-time-wrapper">
                        <span className="message-time">{msg.timeStr}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="transcript-empty-state text-center py-4">
              <p className="m-0 text-muted italic">No transcript available for this call.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default TranscriptView;

