# What the Vistara platform actually does at call time

Write the prompt for the platform as it really behaves. Several of the worst live failures came from prompts written for features the platform does not have.

## What the live agent receives

1. **A fixed preamble** (added by the platform, you do not write it):
   - Short turns by default; the agent's pace can allow a slightly longer explanation.
   - Answer the caller's current question first. Ask at most one question, and only if a detail is still needed.
   - Speak only in the active language and its native script, numbers as words.
   - When ending the call, speak a closing line and call `end_call` in the same turn.
   Your prompt must not contradict this. A next step can be an answer, a hand-off, a missing detail, or a closing.
2. **A callback line** chosen by the agent's follow-up setting (polite: accept the customer's time; aggressive: push for one or two days).
3. **Your system prompt**, inside `INSTRUCTIONS:`.
4. **The post-call record fields** describe what to extract from the conversation or copy from call data. They are not a list of questions to ask. Write live questions only for details the job requires and the caller has not already supplied.
5. **The tools**, appended automatically:
   - `end_call`: always present. Takes the closing line as an argument. The closing line must also be spoken in the reply text. Never route the closing only through the tool argument (one agent spoke raw `</arg_value>` markup).
   - `transfer_call`: only if transfer departments are configured. The agent says a short hold line first.
   - `switch_language`: when additional languages are configured.
   - `search_knowledge_base`: when Knowledge Bases (PDFs, website links, FAQs, or text documents) are attached to the agent. Searches those documents on demand and returns the top matching snippets. Only call it for factual details (pricing, policies, features, locations, FAQs) covered by the attached sources; answer strictly from what it returns, and if nothing matches, say the team will confirm.
   - One tool per configured agentic action (its name and description).
   Nothing else exists: no booking system, no SMS, no WhatsApp, no CRM lookup, no `voice_mail`, no `schedule_callback`, unless it appears in the brief's action list.

## Per-call data: the `[ACTIVE CALL CONTEXT]` block

The first user turn of every call contains:

```
[ACTIVE CALL CONTEXT]
* Customer Name: …
* Customer Phone: on file (private)
* Current Date & Time (IST): Saturday, 14 Nov 2026 · 4:05 PM IST (afternoon; tomorrow is Sunday, 15 Nov)
* <column label>: <value>     ← one line per campaign CSV column
```

- The column label is the description the user typed when mapping the CSV column in the campaign (the brief lists them). Refer to them by label in the prompt: "the Due Date value in the call context".
- On retries, a `[FOLLOW-UP CONVERSATION CONTEXT]` block adds the previous call's summary and answers. The prompt can say: "If there is a follow-up context, acknowledge the earlier call in one short phrase and do not re-ask anything already answered."
- **Tokens are not filled inside the system prompt.** `{{name}}` / `{{customer_name}}` become the literal words "the customer", `{{phone}}` becomes "the customer's phone number", and every other `{{token}}` or `{token}` stays as raw text. Real failures: "Hello the customer, am I audible?", "क्या आपका नाम द कस्टमर जी है?", an unfilled `{{current_date}}` that broke every offer validity check. Never put any token in the system prompt.
- **The Current Date & Time line is the calendar reference.** The platform resolves clear relative dates and checks exact readbacks; there is no precomputed date list or booking window. Use only the business's stated hours and exceptions. Keep caller ID private; the platform can use it for actions and records without reading it aloud.
- For inbound calls and contacts without a name, the Customer Name line is the placeholder word "Customer". The prompt must treat it as unknown (never "Customer जी").
- When the line holds a real name (test calls from the dashboard, callbacks, saved contacts, campaign rows), the agent uses it and never asks for the name. Write the Call Data row so it says both: a real name is used; only the placeholder, empty or gibberish means unknown. A test call where the agent asked for the name with "Deepak" in the context came from a row that only covered the placeholder.
- Values can be empty, a placeholder ("TEMP", "NA", "test", "-"), a junk string, a surname instead of a first name, a date years in the past, or a long English product title. The prompt's Call Data section must say what to do with each column when the value is missing or looks wrong.

## The greeting (first message)

- Stored separately. The platform speaks it first, then tells the agent exactly what it said.
- Only `{{customer_name}}` and `{{<column label>}}` are substituted, and only in the greeting.
- When the name is unknown the platform **deletes** `{{customer_name}}`, so "क्या मेरी बात {{customer_name}} जी से हो रही है?" becomes "क्या मेरी बात जी से हो रही है?". Write greetings that stay grammatical without the name: put the name where its removal leaves a clean sentence (for example after the greeting word, "नमस्ते {{customer_name}} जी, मैं…" becomes "नमस्ते जी, मैं…").
- **Do not write a greeting that only checks the name** ("am I speaking with X?"). If the greeting has no self-introduction, the platform tells the agent to introduce itself next and "ask if now is a good time to speak", which puts a permission gate back in. Always include who is calling, the company and the reason.
- On retries with a previous summary, the platform may write its own short follow-up greeting.

## Engine

Every agent runs on one pipeline: speech-to-text, then the Sarvam 105B text model, then text-to-speech.

- Copies example lines very literally.
- Script and spelling rules are essential: the voice engine reads exactly what is written.
- The greeting is spoken exactly as written.
- Speech-to-text garbles names, places and short replies; English recordings arrive written in Devanagari.

## Voicemail, IVR and call screeners

There is no platform voicemail detection. Every prompt needs the voicemail rule from `objection-library.md`. Speech-to-text often writes English carrier messages in Devanagari ("व्हेन यू हैव फिनिश्ड रिकॉर्डिंग", "इफ दिस पर्सन इज़ अवेलेबल", "स्टे ऑन द लाइन", "आफ्टर द टोन"), so the cue list must include those spellings. The agent cannot stay silent (it must produce a turn), so the rule is: one short line, then `end_call`.
