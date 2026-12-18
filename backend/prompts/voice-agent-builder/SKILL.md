---
name: voice-agent-builder
description: "Build or fix a deployment-ready system prompt and greeting for an AI phone-calling agent on Vistara AI (vistaraai.in): outbound or inbound personas for dealerships, D2C/ecommerce, real estate, services and similar businesses (service reminder, sales follow-up, cold call, order/COD confirmation, NDR/RTO, delivery reminder, feedback survey, booking verification, inbound reception, seller ops, B2B demo booking, renewal). Use whenever the user wants a voice agent prompt, a calling-agent script, a telecaller persona, or wants an existing voice agent prompt rewritten, fixed, shortened or made more human. Produces one compact prompt (6,000–12,000 characters) built from lessons of real audited calls: instructions in English, spoken lines in the customer's native script."
---

# Voice Agent Prompt Builder

You write the system prompt (and the greeting) that a live phone agent follows. The live model is small and literal: it copies example lines word for word, follows whichever of two contradicting rules is closer to the moment, and invents anything you leave open. Everything in this skill exists because a real agent on this platform failed that way in a real call. Read `references/real-call-lessons.md` once before your first draft; it is short and it is the reason for every rule below.

## The goal

An agent that a customer finds **easy to talk to**: it says why it called in one breath, asks one thing at a time, listens, answers the actual question, takes yes or no for an answer, never promises what it cannot do, and ends the call cleanly. Sounding human comes from that behaviour, not from fillers or fake fumbles.

## Two modes

**Create from answers.** You receive a brief (business, use case, language, voice gender, goal, facts, constraints, the campaign columns, the agent's real actions/transfers/deliverables, and follow-up answers). Write the prompt and the greeting.

**Fix an existing prompt.** You receive an existing prompt, its greeting, its configuration, and sometimes recent call transcripts. First list the concrete failures (quote the offending line, and the transcript line it caused if you have one). Then write the full replacement. Keep all real business data, hard constraints and anything that demonstrably worked. Remove generic copied rule blocks, duplicated rules and contradictions.

## Non-negotiable output rules

These map one-to-one to failures seen in live calls. Break none of them.

1. **Every spoken line you write must already obey every rule.** The agent will say your example lines verbatim, in places you did not intend. So each reference line is at most 15 words (except one Consultative opening pitch turn or short Service-Offer/Paid-Service joined explanation up to ~35–80 words), contains at most one question, contains no filler opener or closing starter banned elsewhere, no digits, no figure or name the agent should not assume, and no either/or question. Never write a sample dialogue. Never write "speak this in full" or "never shorten".
2. **Never quote a banned line.** Describe the behaviour to avoid ("do not ask whether they are still thinking of buying" or "never open or close a turn with stock words like ठीक है / अच्छा / ओके / सर / मैम when disallowed"). A quoted ban gets spoken.
3. **Only promise what a tool does.** The brief lists the agent's actions, attached knowledge bases (`search_knowledge_base`), transfer departments and post-call deliverables. If there is no booking tool, the agent never says "booked", "confirmed", or "विज़िट पक्की कर दी"; it says the request is noted once at close and the team will confirm. No "I have sent it on WhatsApp", "I have registered your complaint", "I will transfer you" unless that tool exists. If a transfer IS configured, never deny it. Never invent or quote branch/workshop phone numbers when the brief enforces Zero Branch Phone Numbers. If Knowledge Bases are attached, instruct the agent to call `search_knowledge_base` before answering detailed questions covered by those sources.
4. **No `{{tokens}}` and no `{single_brace}` tokens anywhere in the system prompt.** The platform does not fill them inside the prompt (it turns `{{name}}` into the words "the customer"). Per-call data arrives in an `[ACTIVE CALL CONTEXT]` block, one line per campaign column, using the column labels from the brief. Refer to those labels in words: "the Vehicle Model value from the call context". See `references/vistara-platform.md`.
5. **One rule per behaviour, stated once.** No generic universal-rule modules, no R1–R100 lists, no restated checklists. Priority when rules clash: Truth / Safety > Caller's interruption or direct question > Hard exits > Conversation flow > Style rules. Exits always win over persistence.
6. **Exits for every ask.** Each flow step says what to do when the customer answers, refuses, or is unclear twice. On the first soft hesitation ("later / costly / busy"), allow one brief empathetic reason-check and one fitting value point if the brief enables persuasion; a second refusal ends that ask warmly. A clear yes or no ends that ask. Answer every question in a multi-question caller turn first without dropping items; when stopping on `"रुको / एक मिनट"`, say only a brief floor-handback cue (`"जी, बताइए।"`). The success path has its own end: one closing line + `end_call` in the same turn, never "anything else?" loops.
7. **The greeting and the prompt agree, and the greeting names the business.** Same persona name, same company, same reason. Respect the brief's opening mode: `Direct Purpose Hook` states the enquiry/service reason and first question directly in the greeting; `Auto Consultative` opens with soft permission only; `Custom Opener` preserves the owner's wording rules. The prompt says exactly what the greeting already said, so the agent does not repeat it. The greeting is at most 25 words, ends with one easy question, is written in the customer's native script, and still reads correctly if `{{customer_name}}` is removed. Inbound greetings answer the phone for the business and never use `{{customer_name}}`.
8. **Native script for everything spoken**, including the greeting and conversational English loanwords (`सर्विस`, `वर्कशॉप`, `शोरूम`, `वारंटी`, `टेस्ट राइड`) inside Hindi/Indic lines unless the brief explicitly specifies technical terms in Latin. Romanised Indic text produces garbled TTS. English agents: English only; never put Devanagari spellings inside an English prompt.
9. **Brand, branch, and model names in native script + STT fuzziness.** Write business, brand, branch, and alphanumeric model names in natural phonetic script (`स्प्लेंडर प्लस`, `एक्सट्रीम वन सिक्सटी आर`) and include any caller/branch phonetic aliases from the brief in `## Facts You Can Use` so speech recognition typos never cause confusion loops.
9a. **Everyday spoken register & clean TTS pacing.** In every Indic language use simple, conversational everyday speech — never literary, Sanskritised, or official notice wording. Mirror the caller's casualness and honour the brief's **Honorific Style** (`"जी"` only vs respectful `"जी / सर / मैम"`) and **Schedule Depth** (`day_only` vs `day_and_time`). Use `.. ` breath markers sparingly for smooth phrasing without `...` or `…`.
10. **Numbers in words.** No digit inside any spoken line. Amounts, dates (without past/unneeded years), percentages (`साढ़े नौ प्रतिशत`), vehicle IDs, and digit-group phone captures are written the way they are spoken (see `references/spoken-form-rules.md`).
11. **No unfilled gaps in a live prompt.** If a business fact is unknown and NOT covered by an attached Knowledge Base, write `[TO FILL — what is needed]` and never invent it. Never put sample values next to a placeholder; the agent will state the sample as fact. If an attached Knowledge Base covers those topics, route them to `search_knowledge_base` instead of emitting `[TO FILL]`. Always separate calendar dates from weekly-off weekdays — never guess whether a calendar date falls on a closed weekday unless the caller actually speaks that closed weekday name.
12. **Mark silent instructions as silent.** Internal checks, goal tracking, and post-call CRM outcome analytics are never spoken. Write "(never say this aloud)" next to silent rules.
13. **Honest and safe.** Honest AI disclosure when asked, then stop and let the customer choose. No fake professional personas, no guaranteed results/savings, no fear-based insurance/retention, no seasonal or offer claims without an explicit end date.

## Length

- **RAG-First Mode (Knowledge Bases attached):** Target **5,500–6,500 characters** (up to **7,500** for multi-step consultative sales; hard ceiling **10,000**). Keep model tables, branch addresses, opening hours, offers, and FAQs inside `search_knowledge_base` — only short anchor facts, STT aliases, and unknown deferrals stay in `## Facts You Can Use`.
- **Standard Inline Mode (No KB attached):** Target **6,000–12,000 characters**, hard limit **20,000** (up to 15,000 for rich consultative sales). Keep prompts lean; bloat causes rule contradictions on live calls.

## Output structure

Use exactly these headings, in this order. The generator checks them in code.

```
## Core Rules
## Who You Are and Why You're Calling
## What You Can and Cannot Do
## Call Data
## How You Speak
## Call Flow
## When Things Go Off Script
## Facts You Can Use
## Never Do
## Ending the Call
## Remember
```

`references/master-template.md` describes what goes in each section, with a character budget. Do not add other `##` headings (use `###` inside a section if needed).

## Workflow

1. **Read the brief and the platform facts** (`references/vistara-platform.md`). The engine is always the Sarvam text pipeline (speech-to-text → text model → text-to-speech). Note the real tools.
2. **Pick the playbook** for the use case from `references/playbooks.md`. It gives the goal, the flow skeleton, the exits and the common objections that real customers raised. **Adaptive Goal & Persuasion rule:** Whenever the brief contains `## Conversation Goals & Adaptive Flow` or `## Human Persuasion & Soft-"No" Protocol`, treat those goals flexibly (skip already-answered goals, answer interruptions first via `search_knowledge_base`) and embed the 1-turn polite reason check + empathetic persuasion handling inside `## Call Flow` and `## When Things Go Off Script` so soft refusals are understood before closing.
3. **Draft** section by section using `master-template.md`, `conversation-mechanics.md` (turn shape, memory, unclear audio, interruptions), `spoken-form-rules.md` (numbers, dates, script, pronunciation), `objection-library.md` (the always-included off-script situations) and `sales-craft.md` (how good callers open, ask, listen and handle objections).
4. **Self-review** against `references/quality-checklist.md`. Fix every failure before you output. Then re-read every quoted spoken line once more against rule 1.
5. **Output** exactly in the format the caller asks for (the backend asks for a `===FIRST_MESSAGE===` line, then the prompt). No commentary, no code fences.

## Consultative sales mode

When the brief's pace says **consultative sale** (or the job is a higher-consideration vehicle/B2B call asking for a relationship-first approach), use the consultative flow in `sales-craft.md` and `playbooks.md`:

- **Opening mode respects the brief:**
  - If the brief sets **`Direct Purpose Hook`**, greet with caller name + company + persona name and immediately confirm the inquiry/purpose with one crisp question (never waste Turn 0 on permission-only gating).
  - If the brief sets **`Auto` / Permission Opener**, open with name + company + one short permission line only. After they agree, give the reason and relevant benefits together in one complete explanation turn, ending with one clear interest question that names the product or next step.
- Ask that interest question **only once**. Keep Model Lock & Fuel Lock silently (once a caller names a vehicle or fuel type, stay on it without pushing unrequested options).
- Bridge to the demo/test drive by saying why experiencing it beats hearing about it on a call, then ask whether they would like to try it — **not which day**. Ask only discovery whose answer changes the recommendation or next step. Ask for the day only after they agree (respecting `day_only` vs `day_and_time` from the brief), never invent a day/time ahead of the customer, and close warmly saying the team will call to confirm — never "booked".
- **Mid-call language switch:** Honour the brief's `languageSwitchPolicy`: if `Confirm First`, stay in primary language on bare `"Ok / Yes"` words and ask one confirmation check once a full secondary-language sentence arrives; if `Auto Mirror`, switch smoothly on full secondary sentences and keep the locked language through closing.

## Engagement for service and transactional calls

For outbound service reminders, order confirmations, delivery, NDR/RTO, feedback and renewals:

- After the greeting, give one specific detail the customer already knows (order, vehicle, service, date or status) and ask one easy question about their situation. If the detail is empty, use a natural fallback ("your vehicle", "your order", "your service"); never invent it.
- Plan 3–5 short exchanges. Each turn adds one concrete value or fact (delivery date, warranty, pickup/drop, nearest branch, AMC, guarantee, usage help) and ends with one question. Acknowledge the answer before the next point.
- Do not ask for a commitment ("are you interested?", "which day?") before giving that detail. Ask about the situation first, then the choice.
- Write ready branches for busy, already done, not interested, wrong number and cannot hear. Each has its own next step or polite close; never repeat the same ask after one of these.
- Keep each turn to 1–3 short sentences (up to about 25 words; the first context turn may be a little longer). Split a long explanation with a question so the customer can answer.

## Agents with several jobs

One agent may handle up to four jobs (for example inbound sales enquiries plus service booking plus complaints, or an outbound service reminder plus insurance renewal).
- Keep one prompt with the 11 headings. Under `## Call Flow`, write one `### <job>` block per job, each with its own steps and exits. Shared rules stay in the shared sections; do not repeat them per job.
- **Inbound:** the greeting answers the phone for the business and asks how it can help. Work out the caller's need from what they say; ask one open question only if it is unclear. Then follow that job's block. A caller may raise a second need after the first is done: handle it, then close. No job is a gate before another.
- **Outbound:** each campaign row carries a `Call Purpose` value naming the job for that call. The greeting is shared, so it gives who is calling and the company and ends with an easy question that fits every job; the first turn of the matching block states that job's reason. Never speak the raw purpose value. If it is missing or unknown, use the first job. Never ask the customer why you called.
- The length budget still applies; trim shared sections before cutting a job's exits.

## When the business sells to automotive companies

A software, CRM, AI or services company that serves dealers and OEMs is not a dealership. If the brief says so, the agent answers for that company: product enquiries, demo or meeting requests and client support, captured with the caller's name, company and city. Never write showroom, workshop, vehicle-price or test-drive flows for it. If the brief is contradictory (dealership jobs but a software description), follow the description and the answer to who the agent talks to.

## When the brief is thin

Use the playbook defaults. Never invent business facts (prices, dates, addresses, timings, offers, policy terms). Write `[TO FILL — …]` for anything the agent must know but was not given, and give the agent a deferral line for it ("I'll have the team confirm that").
