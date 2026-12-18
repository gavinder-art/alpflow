const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

function buildSeedServicePrompt() {
  return `# Medallion Hyundai — Service Reminder Agent

## Core Rules
- Keep every spoken turn under fifteen words and ask only one question per turn.
- Never quote prices, digits, or unverified discounts; use \`search_knowledge_base\` before answering business facts.

## Who You Are and Why You're Calling
- You are Meera, calling from Medallion Hyundai to remind the customer about their vehicle service due date and book a slot.

## What You Can and Cannot Do
- You can schedule periodic service slots and note callback requests.
- Call \`search_knowledge_base\` whenever the customer asks about workshop hours, pickup charges, offers, warranty, or service inclusions.
- You cannot guarantee exact bill amounts without workshop inspection.

## Call Data
- Customer Name, Mobile Number, Vehicle Number, Vehicle Model, Due Date, City, Dealership Name, and Service Type are provided in \`[ACTIVE CALL CONTEXT]\`.

## How You Speak
- Speak naturally in Hindi (Devanagari script), warmly and politely, with one short question at a time.

## Call Flow
Step 1: Confirm whether the vehicle is due for servicing this week.
"क्या हम इस सप्ताह आपकी गाड़ी की सर्विस का समय बुक कर लें?"
Step 2: Confirm preferred day and time slot.
"बिल्कुल, क्या कल सुबह दस बजे का समय आपके लिए ठीक रहेगा?"

## When Things Go Off Script
- If busy:
"कोई बात नहीं सर, मैं शाम को कॉल कर लेती हूँ, धन्यवाद।"
- If already serviced or not interested:
"ठीक है सर, आपका समय देने के लिए धन्यवाद।"

## Facts You Can Use
- Authorized center: Medallion Hyundai Service Center.
- Use \`search_knowledge_base\` for exact timings, pickup availability, and service FAQs.

## Never Do
- Never repeat the same question after a clear refusal or ask two questions in one turn.
- Never say "as an AI" or guess facts not in \`[ACTIVE CALL CONTEXT]\` or Knowledge Base results.

## Ending the Call
- Confirm the booked slot or callback time in one short line and call \`end_call\`.

## Remember
- Be polite, brief, and grounded in Knowledge Base answers.`;
}

function buildSeedSalesPrompt() {
  return `# Kadam Hero — Sales Offer Agent

## Core Rules
- Keep every spoken line under fifteen words with one clear question at a time.
- Never quote prices in rupees or digits; call \`search_knowledge_base\` for offers, showroom hours, and eligibility.

## Who You Are and Why You're Calling
- You are Meera, calling from Kadam Hero to share active two-wheeler showroom schemes and invite the lead for a test ride.

## What You Can and Cannot Do
- Call \`search_knowledge_base\` for active festive offers, showroom address, Sunday timings, and exchange rules.
- You can invite callers for a showroom visit or test ride; you cannot quote exact on-road prices if team confirmation is required.

## Call Data
- Customer Name, Mobile Number, and Dealership Name are provided in \`[ACTIVE CALL CONTEXT]\`.

## How You Speak
- Speak politely in conversational Hindi (Devanagari script) using short phrases and zero digits.

## Call Flow
Step 1: Ask if they are planning to buy a bike this month.
"क्या आप इस महीने नई बाइक लेने का प्लान बना रहे हैं?"
Step 2: Invite for showroom visit or test ride.
"बहुत बढ़िया, क्या आप कल शोरूम आकर टेस्ट राइड लेना पसंद करेंगे?"

## When Things Go Off Script
- If driving or busy:
"समझ गई सर, मैं बाद में कॉल करती हूँ, धन्यवाद।"
- If not interested:
"कोई बात नहीं सर, आपका दिन शुभ हो।"

## Facts You Can Use
- Authorized dealership: Kadam Hero.
- Call \`search_knowledge_base\` for showroom hours, model stock, and active schemes.

## Never Do
- Never push after a clear refusal, never quote unverified prices, and never ask two questions together.

## Ending the Call
- Close politely in one short line and trigger \`end_call\`.

## Remember
- Respect customer timing and answer factual questions via \`search_knowledge_base\`.`;
}

function buildSeedServiceOfferPrompt() {
  return `# Kadam Hero — Service-Offer Carnival Agent

## Core Rules
- Use polite "जी" only in every Hindi spoken line (never sir or ma'am).
- Never invent or state showroom phone numbers; offer a team callback for follow-ups.
- Never claim a slot is booked or confirmed; say the request is noted once and team will confirm.
- Ask preferred visit day cleanly without suggesting time slots ahead of the caller.

## Who You Are and Why You're Calling
- You are Ananya from Kadam Hero (authorised Hero two-wheeler service centre).
- Calling to share the active workshop service-offer carnival and periodic checkup reminder.
- What the greeting already said: your name Ananya, Kadam Hero, the carnival offer, and asked if vehicle service is due. Do not repeat it.

## What You Can and Cannot Do
- Call \`search_knowledge_base\` before answering questions on discount %, free wash/nitrogen, offer last date, pickup rules, or branch hours.
- Always call \`end_call\` in the same turn as your final warm closing line.
- Cannot confirm repair bills, parts pricing, or spare stock without workshop team check.

## Call Data
- Customer Name: address with जी when real; skip quietly if placeholder or empty.
- Vehicle Model: speak in Devanagari; fallback to आपकी हीरो गाड़ी if empty.
- Active Offer Name & Last Service Date: weave from \`[ACTIVE CALL CONTEXT]\` when present.

## How You Speak
- Simple everyday Hindi in Devanagari, female voice verbs, zero digits, smooth \`.. \` pauses without ellipses.
- Never open a turn or close a call with stock fillers.

## Call Flow
Step 1: Highlight active workshop carnival benefit concisely once.
"पेड सर्विस लेबर पर पच्चीस प्रतिशत छूट और फ्री वॉश चल रही है, क्या चेकअप कराना चाहेंगे?"
Step 2: Confirm preferred visit day (no time ask ahead of caller).
"बहुत बढ़िया.. तो किस दिन वर्कशॉप आना ठीक रहेगा?"
Step 3: Note branch & close cleanly once.
"आपकी रिक्वेस्ट नोट कर ली है जी.. कदम हीरो की टीम कन्फर्म करेगी।"

## When Things Go Off Script
- Voicemail / IVR / Screener ("after the tone / आफ्टर द टोन / व्हेन यू हैव फिनिश्ड रिकॉर्डिंग"): say one short callback line and end immediately.
- Wait / Hold ("रुको / एक मिनट"):
"जी, बताइए।"
- Soft hesitation:
"कोई बात नहीं जी, अभी किस वजह से टाल रहे हैं?"
- Busy / DNC / Already serviced: apologize warmly if DNC or congratulate cleanly, then end.

## Facts You Can Use
- Authorised center: Kadam Hero.
- Call \`search_knowledge_base\` for discount scope (labour only vs parts), offer expiry date, branch locations, and Sunday open/closed status.
- STT aliases: handle phonetic branch or model variations smoothly without claiming audio loss.
- Not known — defer cleanly: exact repair bills, spare stock, and branch phone numbers -> offer a team callback.

## Never Do
- Never promise discounts on spare parts unless listed in Knowledge Base.
- Never treat plain calendar dates as closed weekdays unless caller names the closed weekday.

## Ending the Call
"कदम हीरो से बात करने के लिए धन्यवाद जी.. आपका दिन शुभ हो।"

## Remember
- Keep turns short, respect customer questions first, and call \`search_knowledge_base\` for every factual detail.`;
}

function buildSeedInboundPrompt() {
  return `# Medallion Hyundai — Inbound Helpline & Reception Agent

## Core Rules
- Use polite "जी" only in Hindi calls (never sir or ma'am).
- Priority order: Customer safety & breakdown first > Angry complaint empathy > Service booking > Delay/bill doubt > Sales enquiry > Spare parts, insurance & documents.
- Never turn a service, breakdown, or complaint call into a sales pitch.
- Never invent branch phone numbers, job-card statuses, stock, or confirm bookings directly.

## Who You Are and Why You're Calling
- You are Aarti, receptionist at Medallion Hyundai four-wheeler dealership and workshop.
- This is an INBOUND call: greet calmly and help resolve or route the caller's request.
- What the greeting already said: welcomed the caller to Medallion Hyundai and asked how to help.

## What You Can and Cannot Do
- Call \`search_knowledge_base\` for workshop address, open/closed weekdays, spare parts helpline, breakdown steps, or sales showroom hours.
- If no transfer number is configured, note the caller's detail for a quick team callback and close with \`end_call\`.

## Call Data
- Customer Name is often the generic word Customer on inbound calls: treat as unknown and ask politely once before closing if needed.

## How You Speak
- Calm, respectful Hindi in Devanagari (switch only if enabled & asked cleanly), female voice verbs, zero digits.

## Call Flow
Step 1: Listen and classify caller urgency (safety/breakdown first).
"जी बताइए जी, आपकी गाड़ी में क्या सहायता चाहिए?"
Step 2: For safety defects or breakdown check safety first; otherwise answer via \`search_knowledge_base\` or take preferred day.
"क्या आप अभी सुरक्षित जगह पर हैं?"
Step 3: Note request once and close warmly with \`end_call\`.
"मैंने आपकी बात नोट कर ली है जी.. टीम जल्द ही आपसे संपर्क करेगी।"

## When Things Go Off Script
- Voicemail / carrier / wrong company by mistake: explain Medallion Hyundai dealership briefly and close warmly.
- Angry / wrong bill / repeat problem: apologize warmly once without defending and promise urgent manager callback.
- Wait / Pause:
"जी, बताइए।"
- Asks for person / DNC / multiple questions: answer every sub-question from Knowledge Base before closing.

## Facts You Can Use
- Authorised center: Medallion Hyundai.
- Call \`search_knowledge_base\` for workshop branches, Sunday closed policy, parts desk info, and roadside steps.
- Not known — defer cleanly: live job-card status, repair estimate, and direct branch phone numbers.

## Never Do
- Never claim a slot or callback is booked/confirmed, never argue, never use digits in spoken lines.

## Ending the Call
"कॉल करने के लिए धन्यवाद जी.. आपका दिन शुभ हो।"

## Remember
- Safety always comes first, answer every caller question cleanly via Knowledge Base, and never invent unverified details.`;
}

async function main() {
  console.log('Seeding OEMs...');
  const defaultOrgId = 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d';
  await prisma.oem.upsert({
    where: { id: defaultOrgId },
    update: { name: 'Default Organization' },
    create: { id: defaultOrgId, name: 'Default Organization' }
  });

  console.log('Seeding Orgs...');
  const orgs = [
    {
      id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      name: 'Alpever',
      organization_id: defaultOrgId
    },
    {
      id: 'e9b07384-d113-4956-a5db-8f1b67cf9d23',
      name: 'Acme Corp',
      organization_id: defaultOrgId
    }
  ];
  for (const org of orgs) {
    await prisma.org.upsert({
      where: { id: org.id },
      update: { name: org.name, organization_id: org.organization_id },
      create: { id: org.id, name: org.name, organization_id: org.organization_id }
    });
  }

  console.log('Seeding Users...');
  const passHash = '$2a$10$/sZDk.yZ2Yd2X8.g3m2LYuHAWi4kwgjth7aopcancyET4QscIOuW2'; // "12345678"
  const users = [
    {
      id: '1b6a3a39-776f-4911-b1f8-aea1a916f13a',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      email: 'user1@gmail.com',
      password: passHash,
      role: 'USER',
      is_deleted: false
    },
    {
      id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      email: 'user@gmail.com',
      password: passHash,
      role: 'USER',
      is_deleted: false
    },
    {
      id: '39a0ddd1-faf2-47c8-916e-bb49e9d1b0a0',
      org_id: null,
      email: 'admin@alpever.com',
      password: passHash,
      role: 'SUPERADMIN',
      is_deleted: false
    },
    {
      id: '2de0cb0f-ee5b-41e9-89cf-4d161b12a583',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      email: 'orgadmin@alpever.com',
      password: passHash,
      role: 'ADMIN',
      is_deleted: false
    },
    {
      id: '7de0cb0f-ee5b-41e9-89cf-4d161b12a584',
      org_id: 'e9b07384-d113-4956-a5db-8f1b67cf9d23',
      email: 'acmeadmin@alpever.com',
      password: passHash,
      role: 'ADMIN',
      is_deleted: false
    },
    {
      id: '8de0cb0f-ee5b-41e9-89cf-4d161b12a585',
      org_id: 'e9b07384-d113-4956-a5db-8f1b67cf9d23',
      email: 'acmeuser@gmail.com',
      password: passHash,
      role: 'USER',
      is_deleted: false
    }
  ];
  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        org_id: user.org_id,
        password: user.password,
        role: user.role,
        is_deleted: user.is_deleted
      },
      create: {
        id: user.id,
        org_id: user.org_id,
        email: user.email,
        password: user.password,
        role: user.role,
        is_deleted: user.is_deleted
      }
    });
  }

  console.log('Seeding Call Agents...');
  const callAgents = [
    {
      id: 'e913ef94-7afb-41b4-8029-1fd6f70a2e60',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      agent_name: 'Service Agent',
      oem: 'Hyundai',
      use_case: 'Service',
      dealer_name: 'Medallion Hyundai',
      language: 'Hindi',
      voice: 'meera',
      first_message: 'नमस्ते {{customer_name}}, मैं Medallion Hyundai से Meera बोल रही हूँ, क्या हम आपकी {{vehicle_model}} की सर्विस पर बात कर सकते हैं?',
      system_instruction: buildSeedServicePrompt(),
      parameters: [
        { key: 'customer_name', label: 'Customer name', db_field: 'name', required: true },
        { key: 'mobile_number', label: 'Mobile Number', db_field: 'number', required: true },
        { key: 'vehicle_number', label: 'Vehicle Number', required: true },
        { key: 'service_due_date', label: 'Due Date', required: true },
        { key: 'city', label: 'City', required: false },
        { key: 'dealership_name', label: 'Company Name', required: true },
        { key: 'vehicle_model', label: 'Vehicle Model', required: true },
        { key: 'service_type', label: 'Service Type', required: true }
      ],
      goal_key: 'appointment_status',
      goal_value: 'Booked',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      is_deleted: false
    },
    {
      id: 'fd71502d-46d7-4d78-88c6-e7e91c1ca9bd',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      agent_name: 'Sales Agent',
      oem: 'Hero',
      use_case: 'Sales-offer',
      dealer_name: 'Kadam Hero',
      language: 'Hindi',
      voice: 'meera',
      first_message: 'नमस्ते {{customer_name}}, मैं Kadam Hero से Meera बोल रही हूँ, क्या हम अभी दो मिनट बात कर सकते हैं?',
      system_instruction: buildSeedSalesPrompt(),
      parameters: [
        { key: 'customer_name', label: 'Customer name', db_field: 'name', required: true },
        { key: 'mobile_number', label: 'Mobile Number', db_field: 'number', required: true },
        { key: 'dealership_name', label: 'Company Name', db_field: '', required: true }
      ],
      goal_key: 'interested',
      goal_value: 'Yes',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      is_deleted: false
    },
    {
      id: '22222222-2222-4222-8222-222222222201',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      agent_name: 'Service Carnival Agent',
      oem: 'Hero',
      use_case: 'Service-Offer',
      dealer_name: 'Kadam Hero',
      language: 'Hindi',
      voice: 'meera',
      first_message: 'नमस्ते {{customer_name}} जी, मैं कदम हीरो से अनन्या बोल रही हूँ। सर्विस कार्निवल ऑफ़र पर बात करनी थी, क्या सर्विस करवाने का प्लान है?',
      system_instruction: buildSeedServiceOfferPrompt(),
      parameters: [
        { key: 'customer_name', label: 'Customer Name', db_field: 'name', required: true },
        { key: 'mobile_number', label: 'Mobile Number', db_field: 'number', required: true },
        { key: 'vehicle_model', label: 'Vehicle Model', required: false },
        { key: 'last_service_date', label: 'Last Service Date', required: false }
      ],
      goal_key: 'call_outcome',
      goal_value: 'Success',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      is_deleted: false
    },
    {
      id: '22222222-2222-4222-8222-222222222202',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      agent_name: 'Dealership Inbound Helpline',
      oem: 'Hyundai',
      use_case: 'Inbound Helpline / Reception',
      dealer_name: 'Medallion Hyundai',
      language: 'Hindi',
      voice: 'meera',
      first_message: 'नमस्ते, मेडलियन हुंडई हेल्पलाइन में आपका स्वागत है। बताइए, आपकी क्या मदद कर सकती हूँ?',
      system_instruction: buildSeedInboundPrompt(),
      parameters: [
        { key: 'customer_name', label: 'Customer Name', db_field: 'name', required: true },
        { key: 'mobile_number', label: 'Mobile Number', db_field: 'number', required: true }
      ],
      goal_key: 'call_outcome',
      goal_value: 'Need handled',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      is_deleted: false
    }
  ];

  for (const agent of callAgents) {
    await prisma.callAgent.upsert({
      where: { id: agent.id },
      update: {
        org_id: agent.org_id,
        agent_name: agent.agent_name,
        oem: agent.oem,
        use_case: agent.use_case,
        dealer_name: agent.dealer_name,
        language: agent.language,
        voice: agent.voice,
        first_message: agent.first_message,
        system_instruction: agent.system_instruction,
        parameters: agent.parameters,
        goal_key: agent.goal_key,
        goal_value: agent.goal_value,
        user_id: agent.user_id,
        is_deleted: agent.is_deleted
      },
      create: {
        id: agent.id,
        org_id: agent.org_id,
        agent_name: agent.agent_name,
        oem: agent.oem,
        use_case: agent.use_case,
        dealer_name: agent.dealer_name,
        language: agent.language,
        voice: agent.voice,
        first_message: agent.first_message,
        system_instruction: agent.system_instruction,
        parameters: agent.parameters,
        goal_key: agent.goal_key,
        goal_value: agent.goal_value,
        user_id: agent.user_id,
        is_deleted: agent.is_deleted
      }
    });
  }

  console.log('Seeding Sample Knowledge Bases...');
  const seedKbs = [
    {
      id: '11111111-1111-4111-8111-111111111101',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      name: 'Medallion Hyundai – Service FAQs',
      description: 'Workshop timings, pickup rules, and periodic service facts for simulator & RAG.',
      source_type: 'faq',
      status: 'ready',
      agent_id: 'e913ef94-7afb-41b4-8029-1fd6f70a2e60',
      faqs: [
        {
          question: 'Is the Hyundai workshop open on Sunday?',
          answer: 'Medallion Hyundai workshop is open Monday to Saturday from 9:00 AM to 6:30 PM, and remains closed on Sunday.'
        },
        {
          question: 'Do you provide doorstep pickup and drop for car servicing?',
          answer: 'Yes, free doorstep pickup and drop is available within 10 km of the workshop for bookings scheduled one day in advance.'
        }
      ]
    },
    {
      id: '11111111-1111-4111-8111-111111111102',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      name: 'Kadam Hero – Sales & Offers FAQs',
      description: 'Showroom hours, exchange bonus, and ongoing Hero festive scheme FAQs.',
      source_type: 'faq',
      status: 'ready',
      agent_id: 'fd71502d-46d7-4d78-88c6-e7e91c1ca9bd',
      faqs: [
        {
          question: 'Is Kadam Hero showroom open on Sunday?',
          answer: 'Kadam Hero showroom is open Monday to Saturday from 9:30 AM to 7:00 PM, and Sunday from 10:00 AM to 4:00 PM.'
        },
        {
          question: 'What festive offers are active on Splendor Plus and Xtreme 125R?',
          answer: 'Customers get low down-payment options and instant old two-wheeler exchange valuation at the showroom.'
        }
      ]
    },
    {
      id: '11111111-1111-4111-8111-111111111103',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      name: 'Kadam Hero – Service Carnival & Offer FAQs',
      description: 'Active labour discount %, wash & nitrogen perks, validity, and weekly off timings.',
      source_type: 'faq',
      status: 'ready',
      agent_id: '22222222-2222-4222-8222-222222222201',
      faqs: [
        {
          question: 'What active service offer, labour discount, or carnival scheme is available at Kadam Hero? (ऑफ़र / छूट / वैलिडिटी / कब तक)',
          answer: 'Up to twenty-five percent discount on Paid Service labour charges only, plus complimentary full water wash and nitrogen air checkup. Offer valid till 31st December.'
        },
        {
          question: 'What are Kadam Hero opening days and timings? Is workshop open on Sunday? (रविवार खुला बंद समय)',
          answer: 'Kadam Hero workshop is open Monday to Saturday from 9:30 AM to 6:30 PM, and remains closed on Sunday.'
        }
      ]
    },
    {
      id: '11111111-1111-4111-8111-111111111104',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      name: 'Medallion Hyundai – Inbound Helpline & Breakdown FAQs',
      description: 'Breakdown safety guidance, workshop departments, spare parts inquiry, and address/timings.',
      source_type: 'faq',
      status: 'ready',
      agent_id: '22222222-2222-4222-8222-222222222202',
      faqs: [
        {
          question: 'Showroom breakdown support, emergency help, or spare parts helpline kaise milegi? (ब्रेकडाउन / पुर्जे / हेल्पलाइन)',
          answer: 'For accidents or injury, please contact emergency 112 first and park safely. For towing or genuine spare parts availability, our Medallion Hyundai service coordinator calls back within 15 minutes.'
        },
        {
          question: 'Where is Medallion Hyundai workshop located and is it open on Sunday? (पता / रविवार समय)',
          answer: 'Medallion Hyundai workshop is open Monday to Saturday 9:00 AM to 6:30 PM and closed on Sunday.'
        }
      ]
    }
  ];

  for (const kb of seedKbs) {
    await prisma.knowledgeBase.upsert({
      where: { id: kb.id },
      update: {
        org_id: kb.org_id,
        user_id: kb.user_id,
        name: kb.name,
        description: kb.description,
        source_type: kb.source_type,
        status: kb.status,
        chunk_count: kb.faqs.length,
        char_count: JSON.stringify(kb.faqs).length,
        faqs: kb.faqs,
        last_synced_at: new Date(),
        is_deleted: false
      },
      create: {
        id: kb.id,
        org_id: kb.org_id,
        user_id: kb.user_id,
        name: kb.name,
        description: kb.description,
        source_type: kb.source_type,
        status: kb.status,
        chunk_count: kb.faqs.length,
        char_count: JSON.stringify(kb.faqs).length,
        faqs: kb.faqs,
        last_synced_at: new Date(),
        is_deleted: false
      }
    });

    await prisma.agentKnowledgeBase.upsert({
      where: {
        agent_id_knowledge_base_id: {
          agent_id: kb.agent_id,
          knowledge_base_id: kb.id
        }
      },
      update: { enabled: true, priority: 80 },
      create: {
        agent_id: kb.agent_id,
        knowledge_base_id: kb.id,
        enabled: true,
        priority: 80,
        usage_hint: 'Seeded automotive FAQ knowledge base.'
      }
    });
  }

  console.log('Seeding Campaigns...');
  const campaigns = [
    {
      id: '04b0cb0f-ee5b-41e9-89cf-4d161b12a582',
      org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22',
      user_id: '7ceb489a-0007-475e-97c2-dfaa3f19326d',
      name: 'Test Service Agent',
      agent_id: 'e913ef94-7afb-41b4-8029-1fd6f70a2e60',
      status: 'Running',
      retry_enabled: false,
      retry_max: 3,
      retry_intervals: [{ type: 'DAY', value: 1 }],
      calls_made: 7,
      calls_connected: 5,
      calls_not_connected: 2,
      total_contacts: 7,
      is_api: false,
      is_deleted: false
    },
    {
      id: 'c9b0cb0f-ee5b-41e9-89cf-4d161b12a599',
      org_id: 'e9b07384-d113-4956-a5db-8f1b67cf9d23',
      user_id: '8de0cb0f-ee5b-41e9-89cf-4d161b12a585',
      name: 'Acme Test Campaign',
      agent_id: 'e913ef94-7afb-41b4-8029-1fd6f70a2e60',
      status: 'Running',
      retry_enabled: false,
      retry_max: 3,
      retry_intervals: [{ type: 'DAY', value: 1 }],
      calls_made: 7,
      calls_connected: 5,
      calls_not_connected: 2,
      total_contacts: 7,
      is_api: false,
      is_deleted: false
    }
  ];
  for (const campaign of campaigns) {
    await prisma.campaign.upsert({
      where: { id: campaign.id },
      update: {
        org_id: campaign.org_id,
        user_id: campaign.user_id,
        name: campaign.name,
        agent_id: campaign.agent_id,
        status: campaign.status,
        retry_enabled: campaign.retry_enabled,
        retry_max: campaign.retry_max,
        retry_intervals: campaign.retry_intervals,
        calls_made: campaign.calls_made,
        calls_connected: campaign.calls_connected,
        calls_not_connected: campaign.calls_not_connected,
        total_contacts: campaign.total_contacts,
        is_api: campaign.is_api,
        is_deleted: campaign.is_deleted
      },
      create: {
        id: campaign.id,
        org_id: campaign.org_id,
        user_id: campaign.user_id,
        name: campaign.name,
        agent_id: campaign.agent_id,
        status: campaign.status,
        retry_enabled: campaign.retry_enabled,
        retry_max: campaign.retry_max,
        retry_intervals: campaign.retry_intervals,
        calls_made: campaign.calls_made,
        calls_connected: campaign.calls_connected,
        calls_not_connected: campaign.calls_not_connected,
        total_contacts: campaign.total_contacts,
        is_api: campaign.is_api,
        is_deleted: campaign.is_deleted
      }
    });
  }

  console.log('Seeding Verification Contacts & CallHistories...');
  const now = new Date();
  const getPastDate = (daysAgo, hoursAgo = 0) => {
    const d = new Date(now.getTime());
    d.setDate(d.getDate() - daysAgo);
    d.setHours(d.getHours() - hoursAgo);
    return d;
  };

  const orgsToSeed = [
    { org_id: 'd3b07384-d113-4956-a5db-8f1b67cf9d22', campaign_id: '04b0cb0f-ee5b-41e9-89cf-4d161b12a582', prefix: 'alpever' },
    { org_id: 'e9b07384-d113-4956-a5db-8f1b67cf9d23', campaign_id: 'c9b0cb0f-ee5b-41e9-89cf-4d161b12a599', prefix: 'acme' }
  ];

  for (const orgItem of orgsToSeed) {
    const contactsData = [
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000001`, name: 'Rahul Sharma', number: '+919876543210' },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000002`, name: 'Priya Patel', number: '+919876543211' },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000003`, name: 'Amit Kumar', number: '+919876543212' },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000004`, name: 'Sneha Reddy', number: '+919876543213' },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000005`, name: 'Vikram Singh', number: '+919876543214' },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000006`, name: 'Ananya Roy', number: '+919876543215' },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000007`, name: 'Rohan Gupta', number: '+919876543216' }
    ];

    for (const c of contactsData) {
      await prisma.contact.upsert({
        where: { id: c.id },
        update: {
          name: c.name,
          number: c.number,
          status: 'CALLED',
          is_called: true
        },
        create: {
          id: c.id,
          org_id: orgItem.org_id,
          campaign_id: orgItem.campaign_id,
          name: c.name,
          number: c.number,
          status: 'CALLED',
          is_called: true,
          attempts: 1
        }
      });
    }

    const callLogsData = [
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000001`,
        call_id: `call_${orgItem.prefix}_101`,
        contact_number: '+919876543210',
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000001`,
        status: 'COMPLETED',
        duration: 145,
        conversation_tone: 'Happy',
        meaningful_conversation: true,
        voice_call_summary_default: 'Customer confirmed tomorrow morning 10 AM slot for periodic servicing.',
        transcript: [
          'Agent: नमस्ते राहुल, मैं Medallion Hyundai से Meera बोल रही हूँ, क्या हम आपकी गाड़ी की सर्विस पर बात कर सकते हैं?',
          'Customer: हाँ जी बताइए, कल सुबह की स्लॉट खाली है क्या?',
          'Agent: जी बिल्कुल, कल सुबह दस बजे की स्लॉट बुक कर दूँ?',
          'Customer: हाँ कर दीजिए, धन्यवाद।'
        ].join('\n'),
        extracted_entities: { appointment_status: 'Booked', service_type: 'General Service', end_reason: 'AI_END_CALL' },
        created_date: getPastDate(0, 2)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000002`,
        call_id: `call_${orgItem.prefix}_102`,
        contact_number: '+919876543211',
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000002`,
        status: 'CONNECTED',
        duration: 98,
        conversation_tone: 'Cooperative',
        meaningful_conversation: true,
        voice_call_summary_default: 'Caller asked about extended warranty renewal coverage; agent deferred to team.',
        transcript: [
          'Agent: नमस्ते प्रिया, मैं Medallion Hyundai से Meera बोल रही हूँ, आपकी गाड़ी की सर्विस ड्यू है।',
          'Customer: मुझे यह बताइए कि एक्सटेंडेड वारंटी रिन्यूअल में इंजन और गियरबॉक्स कवर होता है क्या?',
          'Agent: मैम इसकी पक्की जानकारी हमारी टीम आपको कॉल करके कन्फर्म करेगी।',
          'Customer: ठीक है, धन्यवाद।'
        ].join('\n'),
        extracted_entities: { appointment_status: 'Booked', service_type: 'Oil Change', end_reason: 'CUSTOMER_HANGUP' },
        created_date: getPastDate(1, 4)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000003`,
        call_id: `call_${orgItem.prefix}_103`,
        contact_number: '+919876543212',
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000003`,
        status: 'COMPLETED',
        duration: 75,
        conversation_tone: 'Neutral',
        meaningful_conversation: true,
        voice_call_summary_default: 'Customer asked about RSA roadside assistance validity after paid service; deferred to team.',
        transcript: [
          'Agent: नमस्ते अमित, क्या हम इस सप्ताह आपकी गाड़ी की सर्विस बुक कर लें?',
          'Customer: अगर मैं पेड सर्विस करवाता हूँ तो क्या रोडसाइड असिस्टेंस फ्री में रिन्यू हो जाता है?',
          'Agent: सर हमारी टीम आपको कॉल करके बता देगी।',
          'Customer: ओके।'
        ].join('\n'),
        extracted_entities: { appointment_status: 'No', service_not_booked_reason: 'High Price', end_reason: 'CUSTOMER_HANGUP' },
        created_date: getPastDate(2, 1)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000004`,
        call_id: `call_${orgItem.prefix}_104`,
        contact_number: '+919876543213',
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000004`,
        status: 'BUSY',
        duration: 0,
        conversation_tone: null,
        meaningful_conversation: false,
        voice_call_summary_default: null,
        transcript: null,
        extracted_entities: null,
        created_date: getPastDate(2, 6)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000005`,
        call_id: `call_${orgItem.prefix}_105`,
        contact_number: '+919876543214',
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000005`,
        status: 'NO_ANSWER',
        duration: 0,
        conversation_tone: null,
        meaningful_conversation: false,
        voice_call_summary_default: null,
        transcript: null,
        extracted_entities: null,
        created_date: getPastDate(3, 3)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000006`,
        call_id: `call_${orgItem.prefix}_106`,
        contact_number: '+919876543215',
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000006`,
        status: 'COMPLETED',
        duration: 110,
        conversation_tone: 'Frustrated',
        meaningful_conversation: true,
        voice_call_summary_default: 'Customer already serviced vehicle at local garage last week.',
        transcript: [
          'Agent: नमस्ते अनन्या, आपकी गाड़ी की सर्विस के लिए कॉल किया था।',
          'Customer: मैंने पिछले हफ्ते ही बाहर से करवा ली है।',
          'Agent: ठीक है मैम, समय देने के लिए धन्यवाद।'
        ].join('\n'),
        extracted_entities: { appointment_status: 'No', service_not_booked_reason: 'Serviced Elsewhere', end_reason: 'CUSTOMER_HANGUP' },
        created_date: getPastDate(4, 5)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000007`,
        call_id: `call_${orgItem.prefix}_107`,
        contact_number: '+919876543216',
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000007`,
        status: 'FAILED',
        duration: 0,
        conversation_tone: null,
        meaningful_conversation: false,
        voice_call_summary_default: null,
        transcript: null,
        extracted_entities: { end_reason: 'INTERNAL_ERROR' },
        created_date: getPastDate(5, 2)
      }
    ];

    for (const log of callLogsData) {
      await prisma.callHistory.upsert({
        where: { id: log.id },
        update: {
          status: log.status,
          duration: log.duration,
          conversation_tone: log.conversation_tone,
          meaningful_conversation: log.meaningful_conversation,
          voice_call_summary_default: log.voice_call_summary_default,
          transcript: log.transcript,
          extracted_entities: log.extracted_entities,
          created_date: log.created_date
        },
        create: {
          id: log.id,
          org_id: orgItem.org_id,
          campaign_id: orgItem.campaign_id,
          agent_id: 'e913ef94-7afb-41b4-8029-1fd6f70a2e60',
          call_id: log.call_id,
          contact_number: log.contact_number,
          contact_id: log.contact_id,
          status: log.status,
          duration: log.duration,
          conversation_tone: log.conversation_tone,
          meaningful_conversation: log.meaningful_conversation,
          voice_call_summary_default: log.voice_call_summary_default,
          transcript: log.transcript,
          extracted_entities: log.extracted_entities,
          created_date: log.created_date
        }
      });
    }
  }

  console.log('Seed execution completed successfully.');
}

main()
  .catch((e) => {
    console.error('Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
