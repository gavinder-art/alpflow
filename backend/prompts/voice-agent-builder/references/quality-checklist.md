# Quality Checklist and Call Audit Scorecard

Two parts. **Part A** checks a prompt before it ships (run it on every draft; fix every failure). **Part B** scores real call transcripts (used by the updater's "fix my calls" mode and for audits). The same failures show up in both: Part A prevents what Part B finds.

## Part A — Prompt checks

### Structure and size
- [ ] Exactly the 11 required `##` headings, in order, nothing else at `##` level.
- [ ] Target **5,500–6,500 chars** in RAG-First mode (up to 7,500 for consultative sales, hard limit 10,000); **6,000–12,000 chars** when inline (hard limit 20,000). No generic rule dumps or contradictions.
- [ ] Zero branch/workshop phone numbers anywhere in the prompt when `Zero Branch Phone Numbers` is enabled (and no live transfer number configured).
- [ ] Zero phantom booking claims (`"booked"`, `"confirmed"`, `"पक्की कर दी"`) when no booking tool is configured.
- [ ] Respects **Honorific Style** (`ji_only` has zero sir/ma'am titles in spoken lines) and **Schedule Depth** (`day_only` asks day cleanly without guessing time/daypart).
- [ ] No `{{token}}` and no `{single_brace}` token anywhere in the system prompt. Call data referenced by column label in words.
- [ ] No `[TO FILL]` unless the fact was genuinely not provided (then it is flagged to the user).
- [ ] No HTML, stray `**`, or broken markdown from copy-paste.

### Greeting
- [ ] Same persona name, company and reason as the prompt.
- [ ] Respects **Opening Mode** (`Direct Purpose Hook` states enquiry/service reason in greeting; `Auto Consultative` uses soft permission only; `Custom Opener` honours owner draft). ≤ 25 words, ends with one easy question.
- [ ] Native script for the agent's language (no romanised Hindi/Marathi/etc.).
- [ ] Still grammatical with `{{customer_name}}` deleted.
- [ ] Introduces who and why (not a name-check-only greeting).
- [ ] The prompt states what the greeting already said.

### Every quoted spoken line (re-read each one)
- [ ] Quick/service: ≤ 25 words. Consultative sale: the opening explanation turn up to 5 sentences (about 80 words); later turns 1–3 sentences (about 15–45 words). Either way: at most one question, no either/or question, no filler ending, and no intent (interest, day, time) asked twice in different words.
- [ ] No digits; amounts, dates, times written in words.
- [ ] Does not start with a filler the prompt bans; contains no phrase the prompt bans.
- [ ] Contains no figure, name, model, date or slot the agent should not assume (no sample values).
- [ ] Promises nothing that no tool performs.
- [ ] Native script, correct gender forms.

### Behaviour rules present
- [ ] The first turn after the greeting gives one specific detail from the call data or call reason (order, vehicle, service, date or status) and one easy question; a natural fallback is used when the detail is empty.
- [ ] Quick/service flow has 3–5 short exchanges, each with one concrete value or fact and one question; the agent acknowledges the answer before the next point. A consultative sale instead explains the relevant benefits together in its opening turn and asks only discovery whose answer changes the recommendation or next step — no quota, no drip-fed benefits, no filler questions.
- [ ] Ready branches for busy, already done, not interested, wrong number and cannot hear, each with its own next step or polite close.
- [ ] Two-ask limit, stated as winning over any "keep asking" rule.
- [ ] Yes ends the ask; confirm at most once.
- [ ] Answer first, then stop or continue the pending step — no "anything else?" loops.
- [ ] Each flow step has answered / refused / unclear exits. No gate questions.
- [ ] Success path closes immediately.
- [ ] Limits (closed days, hours, minimums) are said only when the customer's answer breaks them, never glued to the question. Re-asks are shorter than the first ask.
- [ ] The Call Data name row says a real name is used and never asked for; only the placeholder, empty or gibberish counts as unknown.
- [ ] Inbound: a need that sounds outside the business is confirmed once before the caller is turned away (speech-to-text mishears).
- [ ] Read back the chosen day, its date from the call clock, and the caller's time or range. No obsolete date lists or sample dates.
- [ ] Universal off-script set present: voicemail/IVR (with Devanagari cue spellings), busy, wrong person/data mismatch, unclear audio, already done, complaint/refund/legal, mild irritation, "are you a bot" (honest, then stop), do-not-call, other language, asks for a person.
- [ ] "What You Can and Cannot Do" matches the configured actions, attached knowledge bases (`search_knowledge_base`), and transfers exactly; a configured transfer is never denied.
- [ ] **U4 Multi-Question Answer-All Rule** & **U6 Unconditional `"रुको / एक मिनट"` Stop** (`"जी, बताइए।"`).
- [ ] **Weekly-Off Date Protection:** Calendar dates never confused with closed weekdays; weekly-off checks fire only when caller speaks that closed weekday name.
- [ ] **U2 Language Switch Policy (`Confirm First` vs `Auto Mirror`):** single `"Ok / Yes"` words never trigger a language switch.
- [ ] Dynamic **STT Phonetic Aliases** included in `## Facts You Can Use` for configured branch names, selected OEM models, or feedback rating quirks.
- [ ] No banned stock filler starters right at closing or turn start; happy vs complaint closings clearly separated, closing + `end_call` in same turn.

### Consultative sale checks (only when the brief says consultative sale)
- [ ] Opens with a short permission line, then reason and the relevant benefits together in one complete explanation turn — not a demo day, and not one benefit drip-fed per turn.
- [ ] Ends that turn with one interest question that names the product, vehicle or next step; the same interest intent is never asked again in different words.
- [ ] Checks interest before the demo/test-drive ask; the bridge asks whether they would like to try it, never which day.
- [ ] Asks only discovery whose answer changes the recommendation or next step, one at a time; acknowledges each answer; no minimum count, no survey mode, no filler questions (e.g. daily distance when range was explained and never questioned).
- [ ] Opening explanation up to 5 sentences (about 80 words); later turns 1–3 sentences (about 15–45 words), one question only while a step is pending, no empty filler. If the customer interrupts with a question, it is answered first and the pending step continues without restarting the pitch. A short natural reaction ("अच्छा", "समझ गई") is allowed when followed by value or a question.
- [ ] Never ends a turn with "बताइए" alone.
- [ ] Asks the day only after agreement, then the time only if not given; closes warmly (thanks + a good wish in the call language) with a read-back and a team callback to confirm/fix the meeting; if they give a window, offers one specific time inside it; never claims booked/confirmed.
- [ ] Spoken lines are in native script (Devanagari for Hindi), not Roman Hindi.

### Facts and safety
- [ ] Every business fact came from the brief (or is routed to `search_knowledge_base` when covered by an attached Knowledge Base). Unknowns not in the brief or knowledge bases have a deferral line, not a guess.
- [ ] Offers and seasonal lines have an end date.
- [ ] One source of truth per fact (no "COD" in one place and "prepaid" in another).
- [ ] No fake professional persona, guaranteed results, "no side effects", skin-whitening, fear-based retention, approval promises.
- [ ] Banned behaviours described, never quoted.
- [ ] Internal checks and labels marked "(never say this aloud)".

## Part B — Call audit scorecard (per call, count occurrences)

| # | Failure | What to look for |
|---|---|---|
| 1 | Repetition | Same question or line 3+ times |
| 2 | Stacked ask | Two questions or two data requests in one turn |
| 3 | Missed answer | Clear yes/no/answer given, agent asks again or keeps pushing |
| 4 | Steamrolled | Objection, concern or question ignored; pitch continues |
| 5 | Monologue | Agent turn over 35 words for quick/service; for consultative sale, over about 80 words for the opening explanation turn or over 60 words for any later turn, or a consultative turn with no value |
| 5a | Stretched call | Same intent (interest, day) asked again in different words; benefits drip-fed one per turn after a thin opening; a filler discovery question whose answer changes nothing |
| 6 | Tic | Same opener on consecutive turns ("ठीक है जी", "I understand, sir") |
| 7 | Invention | Guessed a garbled word, invented a fact/date/price/record, or promised an action with no tool ("booked", "sent", "registered") |
| 8 | Broken surface | Greeting with empty name, "the customer" spoken, wrong script, internal label spoken, wrong persona name |
| 9 | Bad ending | No closing, closing twice, cheerful close to an angry customer, reopened after closing, did not let a leaving customer go |
| 10 | Hearing/permission loop | "Can you hear me" or "is this a good time" more than once, or glued to a question |
| 11 | Voicemail/IVR | Talked to a recording, screener or hold message for more than one turn |

Also record: goal reached (yes/no), and the most human moment (quote) — keep what produced it.

For each failure, find the cause in the prompt: the line that produced it (often an example line or a gate) or the rule that existed but lost to another rule. Fix the cause, not the symptom.
