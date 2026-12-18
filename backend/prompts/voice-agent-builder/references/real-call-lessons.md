# Real-Call Lessons

From an audit of 42 live agents and 298 connected calls on this platform (November 2026): each agent's full prompt read next to its last ten connected transcripts, every failure traced to the prompt line that caused it. Quotes are lightly anonymised. Never copy a BAD line into a prompt.

## How often things went wrong

| Failure | Share of calls |
|---|---|
| Agent turn over 35 words (almost always a scripted line or the greeting) | 58% |
| Promised an action with no tool, or invented a fact / date / price / record | 49% |
| Same question or line three or more times | 36% |
| Bad ending (none, twice, cheerful to an angry customer, would not let go) | 35% |
| Two questions in one turn | 30% |
| Kept pushing after a clear yes or no | 29% |
| Voicemail / IVR / screener handled correctly | almost never |

## The ten lessons

1. **Example lines become the script.** The live model says sample lines word for word, in the wrong places. A banned line quoted in a "never say" list was spoken in 5 of 8 calls. A two-question example beat the one-question rule. Sample values were stated as fact: a webinar topic, a bike model, "today at four". "Vary this" and "never recite" did not help. → Every spoken line you write must itself obey every rule; describe bans instead of quoting them.

2. **Length does not buy obedience; contradictions cause failures.** About 25,000 characters of generic copied rule modules had no visible effect and contained the contradictions ("never close until a day is given" vs "close after two refusals"; "never say ठीक है" vs scripted "ठीक है, …"). The model leaned toward pushing. A 45,000-character prompt was cut off mid-word. A cleanly structured 28,000-character prompt beat the 45,000-character ones, and a 594-character prompt with one goal and clear exits captured its answer in 9 of 10 calls. → Short, one rule per behaviour, say which rule wins.

3. **Phantom actions are the biggest problem.** Agents with no tools promised bookings, callbacks, WhatsApp messages, re-dispatches and "your complaint is registered". BAD: "मैं ही आपका पिकअप कन्फ़र्म कर देती हूँ", "डिलीवरी वाले लड़के को मैंने बता दिया है", "slot booking হয়ে গেছে". One dealer agent's single hard rule — never claim a booking, say the request is noted — gave zero false bookings. → Write "What You Can and Cannot Do" from the real tools.

4. **The platform broke prompts that assumed features it lacks.** `{{name}}` inside the prompt became the words "the customer": "Hello the customer, am I audible?" (28 calls in one agent family). Single-brace `{model}` was never filled. Greetings broke when the name was empty ("Hi, am I speaking with ?") or junk ("Gskgdkggx जी"). Greetings and prompts disagreed on the persona name. Internal notes were read aloud: "अभी दोपहर के तीन बजकर बावन मिनट हो रहे हैं, जो… समय के अंदर है", "मॉडल लॉक है", "not interested के तौर पर नोट कर लेती हूँ". → No tokens in the prompt; mark silent checks as silent.

5. **Exits beat persistence.** Re-asking had no cap (callback time 11×, colour 7×, language 14×). Exits fired only on "severe anger", so "चार बार कॉल कर ली" fell through. "A bare ठीक है is not a yes" and "get a time, not a yes" caused re-asking after real yeses. "Answer, then continue the flow" glued the ask onto every reply. No end for the success path produced "और कुछ पूछना है?" loops with customers who say हाँ by reflex. → Two-ask cap, yes ends the ask, mild irritation ends the push, success closes at once.

6. **Voicemail and screeners need a rule in every prompt.** No audited prompt handled them. One agent talked to an English call screener with its "I only speak Bengali" line; another said "Could you suggest a good time to reach her?" three times to voicemail; another repeated "I didn't catch that" about fifty times to a radio ad. Speech-to-text writes English recordings in Devanagari ("व्हेन यू फिनिश टॉकिंग यू मे हैंग अप", "इफ दिस पर्सन इज़ अवेलेबल"). "Say nothing" rules cannot work. → One line, then end, with cue lists in both spellings.

7. **Unclear audio produces confident nonsense.** "सिंधवा" became "चौदा नोव्हेंबर". "केयरिंग कर दीजिए" (cancel) became "मैंने केयरिंग कर दी है, किट दोबारा मिल जाएगी" — the opposite of what the customer wanted. A fixed "जी, नोट कर लिया" was used to "note" nonsense answers. Romanised Hindi from speech-to-text was treated as a foreign language ("I am not trained for that language"). A domain fix written in the prompt ("बस" means दस in ratings) worked every time. → Never guess; read back outcome-flipping words; give up gracefully after two tries.

8. **Script and numbers.** Romanised prompts and greetings produced romanised speech, and the greeting field slipped past the script rule (one agent: romanised greeting in 10 of 10 calls). Devanagari spellings inside English prompts leaked into English and Kannada speech. Regional scripts (Bengali, Gujarati, Marathi, Malayalam) were reproduced perfectly. Prices written as digits were misread ("नब्बे निन्यानवे"); prices written in words were not. → Native script everywhere, amounts in words.

9. **Turn shape.** Either/or questions offering the "no" option handed customers the exit. Permission gates and "can you hear me?" glued to questions wasted the opening. Mandatory multi-fact pitch turns became 60-word monologues, and one copied the example's budget over the customer's own. What worked: day first then time; price and specs only when asked; discovery questions that mirror the customer's words; short exact lines of about fifteen words.

10. **Risk and trust.** Fake doctor personas, "guaranteed results", skin-whitening claims and fear-based retention ("आपका फ़ेस और ज़्यादा खराब हो जाएगा") appeared in production prompts; the model then improvised new medical claims and even told a cash-on-delivery customer the order was already paid online, because two facts in the prompt disagreed. A Diwali hook kept running after Diwali. Admitting to being an AI and pitching in the same turn ended the call 3 of 3 times.

## Patterns that worked (keep them)
- A short "Rule #0" of use-case hard rules at the top.
- A call-data table with an "if empty" column.
- A "not available, never guess" list and a "what you are NOT" section, plus one written deferral line.
- Narrow branches for already done / cancelled / denied order / safety-critical defect.
- A location-to-branch map for multi-branch businesses stored cleanly in RAG (`search_knowledge_base`) with zero hardcoded phone numbers unless transfer is configured.
- A direct-transfer shortcut for callers who ask for a department.
- One 3-part closing line plus `end_call` in the same turn (separate warm happy close vs calm complaint close; zero filler opening words).
- Concrete facts with amounts in words (`.. ` natural breath pauses without ellipses).
- Discovery plus mirroring for sales calls (Model Lock + Fuel Lock; no filler usage questions).
- One clear goal with explicit "if no, ask reason gently once, then close".

## Additional dealership & automotive failures seen in v4/v5 audits (avoid every one)
11. **Phantom visit confirmations:** Agents said a showroom visit was finalised when no calendar/booking API existed. → Always state the request is noted once inside closing, with the team confirming.
12. **Calendar dates treated as closed weekdays:** An agent saw a plain date string (e.g. a numeric December date) and wrongly lectured that Sunday was closed, or assumed `"कल / परसों"` / `"किस समय आएंगे?"` ahead of the caller. → Apply closed-weekday checks ONLY when the caller speaks that weekday name; obey `day_only` scheduling when set.
13. **STT garbling branch & rating words:** Regional branch names or numeric rating words came through phonetically distorted (`"बस"` instead of `"दस"`), causing fake `"I cannot hear you"` loops. → Keep dynamic phonetic/STT aliases in `Facts You Can Use`.
14. **Blind answer-then-pitch leakage:** When a caller asked about workshop hours or service timing mid-call, the agent appended an unrelated branch list or appointment pitch instead of stopping cleanly after answering. → Answer every question in a multi-question turn completely, then stop cleanly.
15. **Silent language switching on bare "Ok / Yes":** Short English confirmations switched a Hindi call to English mid-sentence, or `"सर / मैम"` leaked into calls configured strictly for `"जी"` honorifics. → Honour `Confirm First` vs `Auto Mirror` and strict `"जी"`-only address settings.
