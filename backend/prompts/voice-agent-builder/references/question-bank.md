# Question Bank

Used in two places:
1. The **New Agent** form asks the fixed questions below (defined in code in `src/lib/agentBuilderQuestions.js`). Their answers arrive in the brief.
2. The **follow-up step** asks 3–6 extra questions chosen by AI from the guidance below, based on the fixed answers. Their answers also arrive in the brief.

## Fixed questions (always asked)

| id | Question | Type |
|---|---|---|
| business_name | Business name | text |
| business_description | What does your business do? | textarea |
| industry | Industry | radio |
| call_direction | Outbound or inbound | radio |
| use_case | What should this agent do? Up to 4 jobs, filtered by industry and direction (wording adapts to the industry) | multi |
| call_reason | Outbound: why the agent is calling and what the customer already knows. Inbound: why customers usually call and what the agent should do for them | textarea |
| success_outcomes | What counts as a successful call (inbound options differ) | multi |
| language / additional_languages | Main language, other languages it may switch to | radio / multi |
| voice_gender | Voice | radio |
| agent_name | Agent name (blank = suggest one) | text |
| tone | Tone | radio |
| data_columns | Columns in your customer sheet, and what to do if one is empty (outbound only; a multi-job outbound agent also gets a `Call Purpose` column) | textarea |
| facts | Facts the agent may tell customers | textarea |
| offers | Current offers, with the last valid date | textarea |
| never_do | Things the agent must never say or do | multi + text |
| handoff | When a human should take over (transfer number / team calls back / never) | radio + text |

## How to choose follow-up questions

Ask only what the fixed answers leave open and what the playbook needs to avoid the failures in `real-call-lessons.md`. Never ask something already answered. Prefer radio/multi with sensible options (and "Other") over open text; use textarea only for facts the user must paste. 3–6 questions, each short, each with a one-line `help` explaining why it matters. Avoid jargon.

Always consider:
- **Missing hard facts the agent will be asked for** (price list, timings, address, delivery window, what is included). Ask for them in one textarea rather than letting the agent invent.
- **What tools exist.** If success involves booking, sending details or callbacks: "Does your team call back to confirm, or does the customer get a message?" so the agent promises only what really happens.
- **Words likely to be misheard** in this business (model names, place names, ratings): "Any names customers say that the agent should recognise (models, areas, branches)?"
- **Regulated claims** for health, beauty, finance, insurance: "Which claims are you allowed to make? (e.g. results timeline, side effects, approval)".
- **What happens on "no"**: "If the customer refuses, should the agent try once more or close politely?"
- **Data quality**: "Is the customer name in your sheet usually the first name?" when names matter.

Per use case, typical follow-ups:

| Use case | Ask about |
|---|---|
| Service reminder | free vs paid service, coupon expiry rule, pickup and drop availability, workshop timings and closed days, branches and areas they serve |
| Sales follow-up | models and price ranges the agent may quote, test ride availability, finance help, showroom timings, whether price may be discussed at all |
| Cold call | who the ideal customer is, the one main pain you solve, proof points (numbers you can stand behind), next step you want (demo, meeting, details) |
| Order confirmation / COD | product names and amounts, delivery window, return/refund policy, what to do if the customer cancels, approved product claims |
| NDR / RTO | courier re-attempt policy, how long until return, can the address/date be changed, refund rules |
| Delivery reminder | delivery window, payment mode and amount, usage instructions they may ask about, OTP rules |
| Feedback / survey | the exact questions and rating scale, what counts as a complaint, who handles complaints |
| Booking verification | which fields to verify, which values are in the sheet, what to do on a mismatch |
| Inbound reception | departments and what each handles, business hours, address, top 5 questions callers ask |
| Inbound sales enquiries | models / products and prices the agent may quote, what to note about each lead, visit or test-drive availability |
| Inbound appointment booking | services offered, days and hours, how bookings are confirmed (team call-back or message), details needed per booking |
| Inbound complaints / support | what the agent may say about status, who handles complaints, urgent cases that need a transfer |
| Visit booking (outbound) | visit days and hours, what the visit includes, address / branches |
| Seller ops | the one action needed, steps for each courier/partner, payout timeline the agent may state |
| Demo booking | demo length, available days/times, decision-maker check, main features to mention only when asked |
| Renewal / collections | due amounts and dates format, payment methods, what to say on hardship, legal language restrictions |

## Output format for generated follow-up questions

```json
{"questions": [
  {"id": "free_service_expiry", "type": "radio", "label": "Can a free service be booked after the coupon expiry date?",
   "help": "So the agent never books a date the workshop will reject.",
   "required": true, "options": [{"value": "no", "label": "No, never after expiry"}, {"value": "yes", "label": "Yes, it's flexible"}],
   "allowOther": false}
]}
```
Types: `text`, `textarea`, `radio`, `multi`. Options only for radio/multi (2–8). ids are snake_case and must not reuse fixed ids.
