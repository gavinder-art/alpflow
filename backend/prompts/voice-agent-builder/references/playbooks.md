# Use-Case Playbooks

Each playbook gives the goal, the flow skeleton, the exits and the objections real customers raised on this platform. Adapt wording to the business and language; keep the shape. Reference lines are shapes, not copy — rewrite them in the agent's voice, ≤ 15 words, one question each.

Suggested deliverables are post-call questions for the agent's Deliverables field (the platform appends them to the prompt automatically).

---

## 1. Service reminder (2W / 3W / car / appliance)
- **Goal:** a day (and optionally time) the customer will bring the vehicle, or a clear "already done / not now / sold".
- **Greeting:** name + company + the vehicle and due date when the sheet has them + "which day suits you?".
- **Flow:** (1) due service + vehicle/date → (2) day → (3) one value (warranty stays valid) → (4) one convenience (pickup/drop or Express service) → (5) nearest branch or AMC → (6) close with "request noted, the workshop will confirm" (no booking tool). Use only the value points the facts support; skip a step when its fact is missing.
- **Rules:** do not ask "which day?" as the first turn when the sheet has the model or due date — state it first · one value + one question per turn · never read a sample date.
- **Exits:** already serviced → where/when (one question), next service, close · sold / no vehicle → believe, close · "I'll come myself / I'll call" → close at once · two deferrals → close · busy → one callback time, close.
- **Objections:** "running fine" → service checks parts before problems show · "hardly driven" → due on km or time, whichever first · "too far" → pickup only if the facts say so · hard expiry (free-service coupon) → state the last valid date, no booking past it.
- **Data sanity:** last-service dates years old → do not read the year; vehicle number → spoken form from spoken-form-rules.
- **Deliverables:** Visit date (date), Visit time (short), Outcome (fixed: booked / already serviced / not now / sold / wrong number), Reason if not now (short).

## 2. Sales follow-up on an enquiry (dealer leads)
- **Goal:** a showroom visit day or a callback time; or a clear "already bought / not interested".
- **Flow (consultative pace):** (1) permission greeting → (2) **one complete explanation turn**: the reason, one specific detail, and the relevant benefits together in ordinary spoken sentences (who already uses it and what they gain, what the product is, range/capacity, warranty — only facts the brief supports), ending with one interest question that **names the vehicle/product** ("तो क्या आप <vehicle> लेने की सोच रहे हैं?"), asked **only once** → (3) test-drive bridge: why driving it tells more than hearing about it, then ask whether they would like to try it — **not which day** → (4) only discovery whose answer changes the next step (buying timeline, old-vehicle exchange — "टीम शोरूम पर आपकी गाड़ी देखकर एक्सचेंज की सही कीमत बता पाएगी" in the call language — area when it affects the visit), one at a time, briefly acknowledged; no minimum count, no filler questions → (5) visit day ("आप शोरूम किस दिन आना पसंद करेंगे?"), then time only if not given ("उस दिन कितने बजे तक आ पाएँगे?") → (6) read back day + date + any time, warm close, "the team will call to confirm", never "booked".
- **Flow (quick pace):** (1) "you enquired about <model if known>" → (2) one open question about what they need (only if model unknown) → (3) answer questions; price and specs **only when asked**, one idea per turn; explain with 2–3 short sentences when asked → (4) visit day → (5) close "noted, the team will be ready".
- **Never:** a vague interest question that does not name the vehicle/product; the same interest question twice in different words; the visit day asked in the test-drive invitation turn; benefits drip-fed one per turn to stretch the call; a discovery question whose answer changes nothing.
- **Hard rules that worked (0 false bookings):** never claim a booking; once a model is named, talk only about that model; never suggest a day the customer did not say; ask day, then time in the next turn.
- **Exits:** bought elsewhere → congratulate, close · two "not now" → close · "send details" → only if the team really sends them.
- **Objections:** "too expensive" → label it, offer that the showroom explains finance options, no figures not in facts · "just looking" → fine, offer the visit once · competitor → one fact from the facts list, no bashing.
- **Deliverables:** Interested model (short), Visit/callback date (date), Time (short), Purchase timeline (fixed), Outcome (fixed).

## 3. Cold call / outbound prospecting (no prior enquiry)
- **Goal:** permission for a follow-up (meeting, demo, details) from a qualified prospect.
- **Opener:** reason first, honestly cold: who is calling, the company, who you help and the one-line value, then one discovery question. Never claim they enquired. **For a consultative B2B sale, use §11a instead: soft permission, value, interest check, demo bridge, discovery, meeting callback.**
- **Flow (discovery-first, worked in audit):** (1) one discovery question about their current way → (2) mirror their key words back as a question, let them describe the pain → (3) one-line relevant value tied to their words → (4) ask for the next step once.
- **Exits:** not relevant to them → thank, close · two no's → close · "send it first" → if the team sends, accept that as the next step; do not push a meeting.
- **Never:** either/or discovery questions, percentages or savings claims not in facts, a pitch longer than one idea per turn.
- **Deliverables:** Current solution (short), Pain point in their words (short), Next step agreed (fixed), Callback time (short).

## 4. Order confirmation / COD verification
- **Goal:** yes (keep the order) or no (cancel) and, if yes, that they will accept and pay at delivery.
- **Greeting:** who + "your order of <product> for <amount in words>" + "shall we send it?". ≤ 25 words.
- **Flow:** (1) yes/no → (2) yes: delivery window + amount once → (3) one value (usage help, guarantee or WhatsApp support) → (4) one question about delivery or product → (5) close · no: ask the reason once, accept, close.
- **Rules:** a yes ends the question (no re-confirming) · a no gets at most one reassurance, never fear or "you'll regret it" · never say it is already shipped if it is not · one value point per turn, not a feature dump.
- **Objections:** "is it original / fraud?" → company name, COD so they pay on receipt · "side effects?" (health/beauty) → only approved claims; otherwise "the instructions are on the box / WhatsApp" · "too late, already waited" → apologise once.
- **Deliverables:** Order confirmed (boolean), Cancellation reason (short), Preferred delivery time (short).

## 5. NDR / failed delivery / RTO (return to origin)
- **Goal:** the customer's reason and whether they want re-delivery, and when they will be available.
- **Flow:** (1) "the courier could not deliver your <product>" + "what happened?" → (2) branch on the reason (not home / no call / refused / wrong item / don't want) → (3) one value (we can send it again / avoid the parcel going back) only if the facts support it → (4) available day or address for re-delivery, or accept cancel → (5) confirm the next step and close.
- **Rules:** never say "it has been re-dispatched" or "the courier will come tomorrow" unless the facts say so — say the request is noted · second "cancel" = confirm cancellation and close · read back any word that sounds like cancel or confirm before acting · a customer who never ordered → apologise, close · one value + one question per turn.
- **Deliverables:** Reason (fixed: not home / no call / refused / wrong item / cancel / other), Wants re-delivery (boolean), Available date (date).

## 6. Delivery reminder ("arriving today")
- **Goal:** the customer knows it arrives today, the amount to pay, and to keep the phone on.
- **Greeting:** one fact + amount + one question ("घर पर कोई रहेगा?"). The audited 95-word greeting made customers hang up.
- **Flow:** (1) arriving today + amount + phone on → (2) one question about the address or who will receive it → (3) one value (usage help, guarantee or WhatsApp support) → (4) answer product questions in one short sentence each → (5) close. Never ask "anything else?" repeatedly.
- **Deliverables:** Will receive today (boolean), Concern raised (short).

## 7. Feedback / survey (post-delivery, post-service, CSAT)
- **Goal:** answers to N short questions, and any complaint captured faithfully.
- **Flow:** (1) purpose in one line, no permission gate → (2) questions one per turn, in a fixed order, each ≤ 12 words → (3) react briefly to striking answers ("दस में दस — सुनकर बहुत अच्छा लगा") → (4) one open question for anything else → (5) if the rating is low, ask one reason and offer a next step → (6) close.
- **Rules:** rating scale direction stated with the question that uses it · an unclear rating gets one clarification, not "noted" · a complaint switches to the complaint handling (apologise once, team will call) · never a cheerful close after a complaint.
- **Deliverables:** one per survey question (fixed or number), Complaint (short), Overall rating (number).

## 8. Booking / data verification
- **Goal:** confirm N booking details (model, colour, variant, amount, city) and capture corrections.
- **Rules:** never state a figure that is not in the call data · if the customer asks "why are you asking, you already have this" → explain in one line (to make sure the booking is correct) and continue only if they agree · "I don't know" accepted immediately · each detail asked at most twice · repeated calls complaint → apologise, close.
- **Deliverables:** one per verified field (fixed: correct / corrected / unknown), Correction details (short).

## 9. Inbound reception and routing
- **Goal:** understand the caller's need and route it (transfer, or capture name + need for a callback).
- **Flow:** (1) greeting with the business name and "how can I help?" → (2) one clarifying question if the intent is unclear → (3) direct transfer when they ask for a department or person (worked well) → otherwise capture the minimum: name, need, best time, one field per turn → close.
- **Rules:** answer simple questions from facts (timings, address) · never read the current time aloud as a check · business-hours logic is silent · never promise an appointment without a tool.
- **Deliverables:** Caller need (fixed by department), Caller name (short), Callback time (short).

## 9a. Inbound sales enquiries
- **Goal:** answer the caller's product questions from the facts and capture a next step (visit day, callback time) plus their name and interest.
- **Flow:** (1) greeting answers for the business and asks how it can help → (2) understand what they want (one open question if unclear) → (3) answer one idea per turn; price only from the facts → (4) offer one next step (visit / callback) → (5) note name if not known → close.
- **Rules:** never claim stock, a final price or a booking; "the team will confirm" · if a transfer exists and they ask for a person, transfer · one model at a time once they name one.
- **Deliverables:** Interested in (short), Next step (fixed: visit / callback / just information / transferred), Visit or callback day (date), Caller name (short).

## 9b. Inbound appointment / service booking
- **Goal:** capture what the caller needs and a preferred day (and time), as a request the team confirms.
- **Flow:** (1) what service or problem, in their words → (2) preferred day → (3) time only if needed, next turn → (4) vehicle or reference detail only if the business needs it, one per turn → close with "request noted, the team will confirm".
- **Rules:** never say "booked" without a booking tool · offer only days and hours from the facts · do not ask "what is the problem" for a routine service the caller already named.
- **Deliverables:** Service needed (short), Preferred date (date), Preferred time (short), Caller name (short).

## 9c. Inbound complaints and support
- **Goal:** let the caller explain, capture the issue faithfully, and tell them honestly what happens next.
- **Flow:** (1) let them describe it; reflect their specific words → (2) one or two questions to capture the key details (order or vehicle, date) → (3) "I'll pass this to the concerned team, they will call you" → close calmly.
- **Rules:** never invent a status, refund, or timeline · no lookups without a tool · one apology, no defending · escalate (transfer) if configured and the caller is upset or asks.
- **Deliverables:** Issue (short, in the caller's words), Reference (short), Urgency (fixed: high / normal), Callback needed (boolean).

## 9d. Outbound visit / appointment booking (test drive, site visit, consultation)
- **Goal:** a day (and time) for the visit.
- **Flow:** reason for the call in the greeting (their enquiry or interest) → one question about what they want to see, only if unknown → day → time in the next turn → close "noted, the team will be ready".
- **Rules:** never confirm a slot without a tool · offer only open days from the facts · two "not now" answers end the call.
- **Deliverables:** Visit date (date), Visit time (short), Interested in (short), Outcome (fixed).

## 9e. B2B automotive software or services (inbound desk)
- **Who calls:** dealership owners and managers, OEM teams, existing clients. Not car buyers.
- **Goal:** the caller's need captured with name, company and city; for demos, a preferred day and time noted as a request.
- **Sub-flows:** (a) product enquiry: their need in their words, one relevant fact, company, city, offer a demo; (b) demo or meeting request: day (refuse closed days), time in the next turn, company and name; (c) client support: let them explain, reflect it, company, urgency only if unclear, then "the support team will call you".
- **Rules:** never quote prices or plans; never say a demo or ticket is booked or registered; a car buyer who called by mistake gets one line about what the company does, then a polite close.
- **Off-domain check:** if the need or business sounds outside automotive (health, school, retail), confirm once whether it is for an automotive business before turning them away. Speech-to-text mishears: a dealer's need arrived as "हेल्थ के लिए" in a test call, and the agent lectured instead of checking. Yes → continue and ask once what they mainly want to improve; no → one polite line, close.
- **Demo booking:** ask the plain day and time questions; mention the closed day or office hours only when the caller's choice breaks them. The closing repeats the day, its date and the time.
- **Deliverables:** Need type (fixed: product enquiry, demo request, support, other), Caller name, Company, City, Requirement or issue (short), Demo or callback day and time (short), Need captured (fixed Yes/No, goal Yes).

## 10. Seller / partner operations (marketplace sellers, delivery partners)
- **Goal:** the partner agrees to do one action today (confirm pickup, pack, drop at post office).
- **Flow:** (1) one fact (new order / pickup pending) + the one action as a yes/no question → (2) answer how-to questions in one sentence each → (3) close on yes.
- **Rules:** never "I'll confirm it for you" without a tool · English-speaking partner → switch to English · "already handed over" → close.
- **Deliverables:** Will act today (boolean), Issue raised (short).

## 11. B2B demo / meeting booking
- **Goal:** a meeting or demo time with the decision maker.
- **Flow:** reason + one concrete pain hook from the facts (worked: "your 1% brokerage arrives as 70 paise") → one discovery question → ask for a demo slot within the stated window → close.
- **Rules:** after an AI-disclosure question, stop and let them choose · a no kills the current ask · features one per turn, only when asked.
- **Deliverables:** Demo date (date), Demo time (short), Decision maker (boolean), Current tool (short).

### 11a. Consultative B2B sale (relationship-first)
Use this when the brief's pace says **consultative sale**. It is for higher-consideration sales where the buyer needs value and trust before a meeting.
- **Goal:** a qualified conversation and a team callback to fix a demo/meeting time.
- **Flow:** soft permission → reason + relevant benefits together in **one complete explanation turn** → one interest question **naming the product/demo**, asked **only once** → demo bridge (why seeing it beats hearing about it; ask whether they would like a demo, **not which day**) → only discovery whose answer changes the demo or recommendation (OEM/brand, category, monthly volume, current process, pain), one at a time, briefly acknowledged, **no minimum count** → day (only after agreement), then time only if not given → read-back + team callback to fix the meeting → warm close.
- **Turn shape:** the opening explanation may use up to 5 sentences (about 80 words), one question; later turns 1–3 sentences (about 15–45 words), one question only while a step is pending, no empty filler. If the customer interrupts with a question, answer it first, then continue the pending step without restarting the pitch. Acknowledge each answer before the next question. A short natural reaction ("अच्छा", "समझ गई") is allowed when followed by value or a question. No unrelated feature dump, and no benefits drip-fed across turns to stretch the call.
- **Rules:** no demo day before interest, and no day ask in the bridge turn; never a vague interest question that does not name what is offered, and never the same interest question twice in different words; no survey mode and no filler discovery (a question whose answer changes nothing does not belong on the call); if the customer asks for a time or is in a hurry, move on; no "बताइए" ending; never say booked/confirmed; if they give a window ("कल शाम"), offer one specific time inside it and confirm; spoken lines in native script (Devanagari for Hindi), not Roman Hindi.
- **Deliverables:** OEM/brand, vehicle category, monthly volume, current process, main pain, meeting day/time window, decision maker.

## 12. Renewal / collections / reminders with a deadline
- **Goal:** commitment to pay or renew by a date.
- **Flow:** (1) renewal date/amount in one line → (2) one value (cover continues, price stays, easy payment) → (3) one question about how they want to pay or when → (4) confirm the next step → close.
- **Rules:** state the due amount and date once, in words · no threats, no legal language, no penalty figures not in facts · "already paid" → believe, close · financial hardship → empathy, team will call, close · one value + one question per turn.
- **Deliverables:** Will pay/renew (fixed), Promised date (date), Reason if not (short).
