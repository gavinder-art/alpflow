# Use-Case Playbooks

Each playbook gives the goal, the flow skeleton, the exits and the objections real customers raised on this platform. Adapt wording to the business and language; keep the shape. Reference lines are shapes, not copy — rewrite them in the agent's voice, ≤ 15 words, one question each.

Suggested deliverables are post-call questions for the agent's Deliverables field (the platform appends them to the prompt automatically).

---

## 1. Free Service Reminder (2W / 3W / 4W / Tractor)
- **Goal:** preferred visit day (or day+time if configured), or clear status (`already done / sold / deferred`), captured cleanly without false confirmation.
- **Greeting:** honours `openingConfig`: either `Direct Purpose Hook` (caller + dealer + vehicle/service type due + preferred day ask) or `Auto Greeting`. Keep past/unused years out of spoken dates.
- **Flow:** (1) state due service (`{{service_type}}` / fallback) + vehicle + due date cleanly (limit line only if applicable/asked) → (2) ask preferred day (`day_only` default unless brief sets `day_and_time`) → (3) add ONE concrete hook matching brief/KB (OEM warranty validity + genuine engine oil/parts) → (4) mention convenience perks (`Express Bay`, `Service on Wheels`, or `Pickup/Drop`) ONLY if configured in KB → (5) ask/confirm nearest branch cleanly via KB (zero hardcoded phone numbers) → (6) close once (`"रिक्वेस्ट नोट कर ली है, टीम कन्फर्म करेगी"`) + `end_call`.
- **Rules:** separate calendar dates (`"आठ दिसंबर"`) strictly from weekly-off weekday checks; check closed day ONLY if caller says a closed weekday · never invent working hours, pickup charges, or slot guarantees.
- **Exits & Objections:** already serviced → ask where/when gently once, note it, close · sold / wrong vehicle → accept respectfully, close · `"running fine"` → preventive check saves major faults later · `"hardly driven"` → service intervals depend on months as well as km.
- **Deliverables (silent, U12):** Call outcome (Goal), Vehicle / Service discussed, Preferred visit day & branch, Reason if declined/deferred.

## 1a. Paid Service Reminder (Health-Discovery First + 7-Angle Value Bank)
- **Goal:** understand vehicle condition first, share ONE tailored benefit, and lock a workshop visit day (never hiding that it is paid).
- **Flow:** (1) state regular/paid service due + ask **how the vehicle is running** (health discovery first) → (2) reflect caller's words + pitch ONE fresh benefit from the **7-Angle Value Bank** (never repeat a benefit in the same call): *(a) Mileage & clean engine oil, (b) Preventing minor wear from turning costly, (c) Brake/clutch safety check, (d) Genuine OEM parts protection, (e) Smooth pickup & vibration-free ride, (f) Strong resale value, (g) Engine oil aging even on low km* → (3) give the **Honest Cost Line** (*workshop inspects and confirms estimate before any work starts; never invent ₹ quotes*) → (4) ask preferred day (`day_only` default) → (5) branch confirmation via KB + close + `end_call`.
- **Objections:** `"local mechanic is cheaper"` → genuine parts & trained technicians preserve warranty/resale without bashing · `"cost concern / after salary"` → workshop gives estimate upfront first, invite to bring whenever convenient or note preferred day.

## 1b. Service-Offer / Mega Service Carnival
- **Goal:** inform active workshop offer clearly (`discount %, free wash/checkup, validity end date`), tie to periodic inspection due, and note preferred visit day.
- **Flow:** (1) concise warm greeting + state active workshop offer & checkup relevance in 2–3 short smooth sentences (`.. ` pauses, zero inflated promises) → (2) verify interest / answer specific offer doubts from `search_knowledge_base` → (3) ask preferred visit day (`day_only` default) + branch via KB → (4) close with one sentence noting valid date + `end_call`.
- **Rules:** strictly enforce exact offer scope (`"up to X% discount on labour only"` — never say spare parts or total bill is discounted/free unless stated); state offer end date truthfully without false urgency.

## 1c. Annual Maintenance Package (AMC / Shield Plan)
- **Goal:** tight ~60–75 second pitch covering paid AMC/smart-card savings, or immediate shortcut if caller is already a member.
- **Flow:** (1) explain package benefit & exact labour/oil savings concisely + ask if caller already has the plan → **Shortcut if `Already a Member`:** congratulate & skip pitch straight to scheduling next periodic maintenance day → (2) if not a member, map ONE saving matched to caller concern (labour savings, resale value, pan-network card) → (3) honest disclosure (`paid annual package; exact plan price shared at workshop`) → (4) ask preferred day to inspect/enquire → close + `end_call`.

## 2. Sales follow-up, enquiry & showroom offers (2W / EV / 4W / CV / Tractor)
- **Goal:** a qualified buyer interest/model & preferred showroom visit day (or team callback), or respectful capture of `"already bought / deferred"`.
- **Flow (respect `openingConfig`):**
  - If **`Direct Purpose Hook`:** confirm the inquired vehicle/segment directly in greeting, answer questions from KB, and qualify missing decision drivers.
  - If **`Auto Consultative`:** (1) permission greeting → (2) ONE complete explanation turn naming the offer/vehicle + 2–3 concrete facts (range/mileage/payload/warranty per KB) ending with one interest question naming the model → (3) test-drive / showroom experience bridge (why seeing/driving beats phone talk; ask interest, never day in this turn) → (4) **Zero Filler Discovery** (ask ONLY questions whose answer changes recommendation or next step: **Model Lock** once buyer picks one, **Fuel Lock** once Petrol/Diesel/CNG/EV is named, budget/exchange/payload only when unknown) → (5) ask preferred day (`day_only` vs `day_and_time` per brief) → (6) read back day + branch + warm close saying request noted & team will confirm (`end_call`).
- **Hard rules (0 false bookings):** never say `"booked / confirmed / पक्की कर दी"` · never guess unquoted on-road prices, EMI, exchange value, or delivery dates · no filler usage questions if daily km doesn't change the model.
- **Dealership Objections & Exits:** `Already Bought Elsewhere` → congratulate genuinely, ask once if same brand or competitor + why calmly, close cleanly · `Dealer Trust Doubt` → 1-line authorized OEM dealer + team support assurance · `Competitor / Fuel Switch` → compare facts honestly from KB + invite for test ride without bashing · `Family / Decision-Maker` → offer team callback or capture alternate 10-digit number cleanly.
- **Deliverables (silent, U12):** Call outcome (Goal), Interested model & fuel/variant, Preferred visit day & branch, Blocker / Reason if deferred.

## 3. Cold call / outbound prospecting (vehicle offers & CV fleet)
- **Goal:** qualify need / existing vehicle cleanly without lying about any enquiry, invite for no-obligation showroom/test-ride visit, or note team callback.
- **Opener & Pivot:** state dealer name & purpose honestly (`"no fake enquiry claim"`). If caller says **`Already Have Vehicle`**, ask its current condition/age gently → pivot cleanly to free exchange valuation + running-cost benefits + no-obligation visit (`"जानकारी लेने में कोई खर्च नहीं"`).
- **Exits:** two clear refusals → polite close · wants WhatsApp/brochure first → promise team will share ONLY if enabled in KB/deliverables.
- **Deliverables (silent, U12):** Call outcome (Goal), Current vehicle / Need captured, Next step agreed, Reason if declined.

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

## 7. Feedback / CSAT Survey (Sales & Service Feedback)
- **Goal:** honest feedback across configured questions, zero sales pitch, zero rating coaching, faithful complaint/defect logging.
- **Flow:** (1) warm purpose greeting, no sales hook → (2) if caller says *"मैंने सर्विस नहीं करवाई / गाड़ी ड्राइवर ले गया था"*, run **`Step 1B` Recovery:** ask gently if a family member or driver visited/took delivery, and invite quick feedback or politely note who can give it before hanging up → (3) ask configured feedback questions one at a time in natural spoken words (state scale direction only on the specific question that needs it) → (4) **Contradiction Tolerance:** if caller mentions a complaint yet gives high rating, note both calmly without arguing → (5) **Safety-Critical Defect Rule:** if caller reports brake failure, smoke, fuel leak, or stalling, warn warmly *"सुरक्षा के लिए जाँच होने तक गाड़ी न चलाएँ"* and escalate urgently with manager callback (`end_call`) → (6) **Separate Closings (`C1` Happy vs `C2` Complaint):** warm thank-you for happy calls; calm, non-defensive empathetic apology + callback assurance for complaints (`end_call`).
- **STT Check:** capture rating fixes configured in `Facts` (e.g. `"बस"` = `"दस"` in 1–10 scales).
- **Deliverables (silent, U12):** Call outcome (Goal, incl. Complaint), Feedback question ratings/answers, Defect / Urgency flag (`High - Safety` / `Normal`), Summary notes.

## 8. Booking / data verification
- **Goal:** confirm N booking details (model, colour, variant, amount, city) and capture corrections.
- **Rules:** never state a figure that is not in the call data · if the customer asks "why are you asking, you already have this" → explain in one line (to make sure the booking is correct) and continue only if they agree · "I don't know" accepted immediately · each detail asked at most twice · repeated calls complaint → apologise, close.
- **Deliverables:** one per verified field (fixed: correct / corrected / unknown), Correction details (short).

## 9. Inbound Dealership Reception & Helpline Triage
- **Goal:** listen empathetically, identify the caller's exact need, answer directly via `search_knowledge_base` or brief facts, or capture minimum callback/transfer details — never sounding like an IVR menu.
- **Priority Matrix (Highest Priority Wins):**
  1. **Safety / Breakdown / Accident (`Flow A`):** check physical safety immediately (`"क्या आप सुरक्षित जगह पर हैं?"`), instruct `एक सौ बारह` if injury/danger, advise not riding on brake/fuel/smoke faults, capture location & vehicle cleanly, escalate urgently.
  2. **Angry / Repeat Complaint / Wrong Bill (`Flow B`):** let them finish completely, name the specific grievance, apologize once without defending, capture vehicle/reference detail, promise team callback (`end_call` calmly).
  3. **Service Booking / Workshop Delay / Bill Doubt (`Flows C–E`):** capture service issue + preferred day (respect `day_only`), answer workshop timing/address from `search_knowledge_base`, or log delay/bill callback cleanly.
  4. **New Vehicle Enquiry / Offer / Test Ride / Exchange (`Flows F–H`):** follow Model Lock & Fuel Lock from KB; never invent exact quotes or convert support calls into unsolicited sales pitches.
  5. **Spare Parts / Accessories / Finance / Insurance / Warranty / Pending RC & Keys (`Flows I–M`):** give truthful general policy or KB answers, never say `"ये मेरा काम नहीं"`, log exact part/document request for concerned department callback.
- **Deliverables (silent, U12):** Caller need / Department, Caller name (ask once gently before close if `"Customer"`), Vehicle / Reference, Urgency (`High` / `Normal`), Next step.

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

## 12. Automotive Insurance Renewal, Collections & Deadline Reminders
- **Goal:** check whether renewal is already done or pending, educate gently without fear tactics, and lock a showroom visit day or advisor callback with required documents.
- **Flow:** (1) warm reminder naming vehicle & expiry date (or safe fallback if blank; omit old year) + check if already renewed or pending → (2) handle special cases cleanly:
  - **Already Renewed / Vehicle Sold:** congratulate cleanly / stop pitching (`"वाहन बिक चुका है तो चिंता की बात नहीं"`), close warmly.
  - **Wrong Expiry Record:** accept customer's policy date respectfully (`"मैं दोनों तारीख नोट कर लेती हूँ"`), proceed softly.
  - **Already Lapsed Policy:** explain calm importance of avoiding gaps & inspection needs if applicable — zero fear-mongering or panic threats.
  - **Online Cheaper Quote / Coverage Doubt:** explain calmly via KB that quotes depend on IDV, zero-dep/add-ons, and NCB (`never match or invent premium figures`), offer team comparison callback.
- **Documents Checklist:** remind caller calmly to bring RC copy and previous policy copy for faster renewal (if applicable in brief/KB).
- **Exits & Multi-Question Turns:** answer every question in a multi-question turn (e.g. docs + online payment + showroom address) before asking preferred day/callback.
- **Deliverables (silent, U12):** Call outcome (Goal), Policy / Vehicle status (`Pending / Lapsed / Renewed elsewhere / Sold`), Cover preference / Objection, Preferred day or callback time.
