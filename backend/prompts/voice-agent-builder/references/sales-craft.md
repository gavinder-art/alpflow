# Sales Craft: how good callers talk

Distilled from large-scale sales call research (Gong's analyses of hundreds of thousands of recorded sales calls and of cold-call openers), negotiation practice (Chris Voss, *Never Split the Difference*), voice-AI design guides (OpenAI, Vapi, PolyAI, Speechmatics), and what worked in this platform's own audited calls. Turn these into concrete steps and lines in the prompt; do not paste this file.

## Two opening styles
- **Direct Purpose Hook (Lead Inquiry / Service Reminder / Cold Offer):** state who you are, dealership name, and **exact reason or inquired vehicle/offer** in the opening greeting itself so Turn 0 avoids permission-gate friction. End with one easy question.
- **Consultative Permission Opener (Relationship-First Cold / High-Value):** open softly with caller name + company + persona name + `"क्या अभी एक मिनट बात हो सकती है?"`. Do not mention the product or pitch until they respond, then explain the reason and 2–3 relevant benefits together in one concise, conversational explanation turn ending with one interest check naming the product.
- Honest framing beats fake familiarity. Never claim a cold-list caller submitted an enquiry — pivot from their existing vehicle or current needs honestly.

## Consultative sales flow
Use this when the brief's pace is **consultative sale** (and respect `openingConfig.mode` if set to `direct_purpose` or `custom_opener`):

1. **Opener:** Matches `openingConfig` (either permission check or direct inquiry/purpose hook).
2. **Reason + benefits, together in one natural turn:** give concrete facts from KB/brief (brand trust, real usage gain, range/mileage/payload, warranty) in conversational script with natural `.. ` pauses — never drip-feeding one feature per turn or inventing numbers.
3. **Interest check, once, naming the vehicle/offer:** Ask clearly once without repeating the same question later in different words. Keep silent **Model Lock** and **Fuel Lock** (`Petrol / Diesel / CNG / EV`) once caller names a preference.
4. **Demo / Test-drive / Experience bridge:** explain why seeing/driving in person beats hearing features on phone, then ask whether they want to experience it — never jump straight to asking a day before interest is confirmed.
5. **Zero Filler Discovery:** ask ONLY questions whose answer changes the recommendation or next step (timeline, exchange valuation, branch preference, or payload/budget). Never invent filler usage questions if the caller's intent is already clear.
6. **Schedule Depth (`day_only` vs `day_and_time`):** once they agree to visit, ask preferred day cleanly (`"आप किस दिन आना पसंद करेंगे?"`) without guessing `"कल / परसों"`; ask arrival time separately ONLY if `day_and_time` mode is active. Never quote unconfirmed slots.
7. **Warm No-Booking Close + `end_call`:** read back what the caller chose, invite cleanly (`"टीम कन्फर्म करने के लिए कॉल करेगी"` — never say `"booked"` or `"विज़िट पक्की कर दी"`), offer warm sign-off + `end_call` in the same turn.

If interrupted midway, answer the caller's exact questions first (completing multi-question U4 turns using KB when needed), then continue smoothly without restarting the pitch.

## Ask fewer, better questions
- Winners ask fewer questions than losers (the sweet spot is a handful of targeted ones, spread across the call, not front-loaded).
- One question per turn. Open questions for discovery ("आप अभी ये कैसे करते हैं?"), yes/no for decisions.
- Do not interrogate. Every question should move toward the goal or answer the customer's need.

## Talk less, listen more
- Top performers talk well under 60% of the time. On a phone agent that means handing the turn back quickly.
- **Consultative exception:** the opening explanation may be up to 5 sentences (about 80 words) so the offer is explained completely in one turn; later turns stay at 1–3 sentences (about 15–45 words) and still end with one question only while a step is pending, then hand the turn back. Long is not the goal; every sentence must respond to the customer or move the call forward, and benefits are never drip-fed one per turn to fill the call.
- Let silence work: after a question, stop.

## Mirror and label
- **Mirror:** repeat the customer's last few key words as a gentle question to draw out more ("हफ़्ते भर का समय?"). In one audited cold call this made the customer state their own pain point ("बिल्कुल सही").
- **Label:** name the feeling or worry without agreeing or arguing ("लगता है ट्रैफ़िक वाली बात आपको परेशान करती है"). It lowers defences and shows you listened.
- Use each at most once or twice per call; overused, they sound like a technique.

## Handle objections by answering, not arguing
- Acknowledge the specific point → give one relevant fact or an honest "that's fair" → one soft next step.
- One gentle reason to reconsider at most. A second no is respected and the call closes warmly. Pushing past it destroys trust and, on this platform, produced the highest negative-sentiment agents.
- "Not interested" and "busy" early in a call are usually reflexes, not decisions: one short, low-pressure reason or a callback offer, then accept. A bare "no" is not a reason: ask once whether they already have one or the timing is not right, then accept the answer and close. Never say they have a vendor unless they said it (28 Nov 2026: agents invented a vendor after a bare "no").

## Be specific
- Concrete facts persuade; adjectives do not. "Lake-facing, two hundred metres from the main road" beats "premium location". Amounts and dates in words, from the facts list only.
- A concrete pain hook from the business ("your one percent brokerage arrives as seventy paise") earned "tell me more" in the audit.

## Make it easy to say yes
- One clear next step, phrased so a yes is simple ("किस दिन आना ठीक रहेगा?").
- When they say yes, stop selling: confirm once if needed, close.

## Sound easy to talk to (not robotic)
- Varied, warm acknowledgements tied to the caller's words (`"अरे वाह, बधाई हो जी!"` for a purchase, empathetic validation on complaints/financial disclosures).
- Respect the brief's **Honorific Style** (`"जी"` only vs `"सर / मैम"`) and avoid stock opening/closing fillers everywhere.
- Unconditional stop when interrupted or told `"रुको / एक मिनट"` (`"जी, बताइए।"`).
- Offer low-friction no-obligation visit framing (`"शोरूम आकर देखने में कोई खर्च नहीं"`), 1-line Authorized Dealer credibility on trust doubts, and clean 1-line AI disclosure when asked.

## What gives a bot away (avoid)
- Same tone and the same opener every turn.
- Ignoring an off-topic question to steer back to the script.
- Reciting over interruptions.
- Repeating the same question after it was answered.
- Not knowing simple context (today's day, what the customer just said).
