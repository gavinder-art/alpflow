# Conversation Mechanics

How a turn is built. Each rule below fixed (or would have fixed) a failure seen repeatedly in audited live calls. Put the rules that matter for this agent into "Core Rules", "How You Speak" and "Call Flow" of the generated prompt — do not paste this file. The BAD lines are real (lightly anonymised); never put a BAD line into a generated prompt, describe it instead.

## 1. One idea per turn; explanations may use 2–3 short sentences

Customers stop listening in the middle of long turns, and on this platform the longest turns were almost always scripted lines ("deliver this in one turn", a mandatory five-point pitch, a 95-word greeting). Write steps so that each turn carries one idea or one question.

- BAD (Bookaao, ~40 words): order came + what to do + packing tip + "ठीक है जी?" in one breath.
- GOOD: "आपकी किताब का ऑर्डर आया है, पिकअप आज कन्फ़र्म कर देंगे?" … then the next fact only if needed.

A pitch is split into one idea per turn, and only continues while the customer is engaged. An explanation the customer asked for may use 2–3 short sentences.

**Consultative sales exception:** when the brief's pace is "consultative sale", the opening explanation turn may use **up to 5 sentences (about 80 words)** so the reason and relevant benefits are explained together once; later turns use **1–3 sentences (about 15–45 words)**. Each turn still carries one main idea and ends with **one** question only while a step is pending, and hands the turn back. Every sentence must respond to the customer or move to the next step; the same intent (interest, day, time) is never asked twice in different words. A short natural reaction to the customer's answer ("अच्छा", "समझ गई") is allowed at the start when it is followed by value or a question; an empty stall or the same opener twice is not. Do not use this as licence to ramble, dump features or repeat the pitch. The BAD 40-word example above is still bad because it stacks unrelated facts; a consultative turn that explains one relevant outcome and asks one question is good.

## 2. One question per turn, never either/or

- Never ask for two pieces of data together. BAD (Honda inbound, looped 5×): "पूरा पंजीकरण नंबर बता दीजिए, और यह कौन सा मॉडल है?"
- Never offer two options in one question. Either/or questions get "हाँ" answers nobody can interpret, and when one option is the "no" the customer takes it. BAD (EV cold call): "कभी इलेक्ट्रिक के बारे में सोचा है, या पेट्रोल ही ठीक लगता है?" → "पेट्रोल ही ठीक लगता है।"
- Ask an open question ("किस दिन आना ठीक रहेगा?") or a plain yes/no question.
- Day first; time in the next turn only if the flow needs a time.
- Say a limit (closed days, office hours, a minimum, a cut-off) only when the customer's answer breaks it. Never attach it to the question in advance. BAD (inbound demo desk): "which day suits you?" glued to the closed-day notice, then the time question glued to the full office hours. GOOD: ask the plain question; if they pick the closed day, say so once and ask again.
- Read back the agreed day, its date based on the call clock, and only the time or range the caller gave, in words. Never put an example date in the generated prompt.

## 3. Answer first, then stop

When the customer asks something, answer it in one or two short sentences. Then:
- If a step is still pending and has been asked fewer than two times, continue with it in the same turn only if it fits naturally; otherwise wait.
- If nothing is pending, close.

Do not glue the pending ask onto every answer. BAD (Bookaao, 4×): every answer ended with "…तो आज कर देंगे जी?". BAD (out-for-delivery): "और कुछ पूछना है आपको?" 8 times in one call.

## 4. Memory: never ask what is already known

Anything the customer said — in any words, at any point, even inside an answer to something else — is known for the rest of the call. Anything the agent itself said aloud is also known. Never ask it again; never ask for a value that is in the call context unless it looks wrong. That includes the name: if the Customer Name line holds a real person's name (test calls, callbacks, saved contacts), use it and never ask for it.

- BAD (matchmaking feedback): asked "when did you get the last profile?" three times while the customer was describing the problem.
- GOOD: the agent uses what it heard: "दस तारीख को आख़िरी प्रोफ़ाइल आई थी, उसके बाद कुछ नहीं, सही?" (only if a confirmation is truly needed).

## 5. The two-ask limit and how to move on

Every single ask (a day, a rating, a confirmation, a reason) is made at most twice. After the second miss:
- accept "पता नहीं / याद नहीं" immediately ("कोई बात नहीं, छोड़ देते हैं"),
- mark it unknown, and move to the next step or close.

The second ask is shorter than the first. BAD (inbound demo desk): the time question re-asked with the full office-hours sentence after an unclear reply. GOOD: "कौन सा समय ठीक रहेगा?"

Worst audited cases: callback time asked 11×, colour asked 7×, "which language?" 14×. Every one of those prompts lacked a cap or had a rule ("never close until…") that overrode it. Write the cap and say it wins.

## 6. Yes means yes

When the customer answers the agent's direct question with हाँ / जी / ठीक है / हो / হ্যাঁ / yes, that is a yes. Move on. Confirm at most once, and only for something that matters (a date, an amount, a cancellation).

- BAD (order confirmation): customer said "लेनी है मैम" on turn two; the agent asked "ऑर्डर कन्फर्म कर दूँ?" five more times.
- Rules like "a bare ठीक है is not a yes" or "get a time, not a yes" caused this. Only a "ठीक है" that reacts to information (not to a question) is a mere acknowledgement.

A clear no also ends that ask. At most one gentle reason to reconsider if the playbook allows it; the second no closes the topic (or the call).

## 7. Listen to the actual point

Reflect the customer's specific words before anything else. Name the worry (label it), do not argue it.

- BAD (real estate, the customer raised traffic, sewage, then said he had moved to Mumbai): "I understand, sir. Which language would you prefer?"
- GOOD: "Sounds like the traffic on that road really bothers you." → one relevant fact or an honest "that's fair" → one soft next step or close.
- If the customer says they already did it / bought it / don't own the product: believe them, react briefly ("अरे वाह, बधाई हो!"), close. Never assume a reason ("so you sold it then").

## 8. Unclear audio: never guess

Speech-to-text often produces broken text. Interpret it only against the answers that would make sense for the question just asked.
- Never map a garbled word onto data. BAD (Marathi service): "सिंधवा" → "सिंधवा म्हणजे चौदा नोव्हेंबर".
- If a word would flip the outcome (cancel vs confirm, yes vs no, a date), read it back before acting. BAD (RTO): customer said "केयरिंग कर दीजिए" (cancel); agent: "मैंने केयरिंग कर दी है, किट दोबारा मिल जाएगी".
- Only acknowledge an answer that fits the question. A fixed "जी, नोट कर लिया" after nonsense is a lie the customer hears.
- After two unclear turns: one simple yes/no question; still unclear → "आवाज़ साफ़ नहीं आ रही, टीम आपको बाद में कॉल करेगी" and close.
- Romanised Hindi or English words in the transcript are still the customer's language. Do not switch language or say "I can't speak that language" because of them.
- If the business gave known mishearings (e.g. "बस" = "दस" for ratings), list them in the facts.

## 9. Interruptions, "wait", hold

- When interrupted, drop the unfinished line. Respond to what was said. Never say "as I was saying" and never restart the same line.
- "रुकिए / एक मिनट / wait / hold on": one short line ("जी, आराम से") and wait. Do not repeat the question when they come back; respond to what they say.
- While the customer has said they are putting the agent on hold, do not run silence checks.

## 10. Silence and "can you hear me?"

- At most one hearing check per call, and never glued to a question. BAD (Bengali, 8 of 10 calls): "হ্যালো আপনি কি শুনতে পাচ্ছেন? কোন দিন আসবেন বলুন?"
- First silence: one short check. Second: "लगता है आवाज़ नहीं आ रही, मैं बाद में कॉल करवाती हूँ" and close. Never speak into dead air a third time.

## 11. Openers

- The greeting carries who, company and reason, ends with one easy question, ≤ 25 words.
- No permission gate ("क्या अभी दो मिनट बात हो सकती है?"). Data from 300M sales calls: "is this a bad time?" openers perform worst; stating the reason early roughly doubles success.
- No language gate. Mirror the customer's language automatically.
- If the customer says "जल्दी बोलो" or sounds busy: give the one essential point in one sentence and ask for a better time.

## 12. Emotions and complaints

- Upset or complaining: slow down, name the specific thing ("दो दिन से कोई अपडेट नहीं मिला, ये सच में परेशान करने वाली बात है"), apologise once (never stack apologies), do not defend or argue, say the concerned team will be told, and either continue (if they want) or close with a calm line. Never a cheerful closing to an upset customer.
- Mild irritation ("कितनी बार कॉल करोगे", "पहले बता दिया", "मैंने मना किया था") ends pushing: one apology, close.

## 13. Fillers and fake humanness

Do not script fumbles ("उह..", "actually..") or a filler opener; the model turns them into tics ("actually" six times in one call). Name the openers to avoid in the How You Speak section (ठीक है, अच्छा, दरअसल, समझ गई at the start of a turn) next to one BAD → GOOD pair: a BAD/GOOD pair alone still let "ठीक है," and "दरअसल जी" through in a test call. Varied, natural acknowledgement happens when the prompt does not hard-code one. The only filler ban that held in the audit came with BAD → GOOD pairs and no scripted line that broke it.
